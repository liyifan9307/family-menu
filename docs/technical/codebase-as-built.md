# 我的家 · 代码实现说明（as-built）

> **口径**：本文描述 **2026-12-01 仓库代码的实际实现**，以源码为准，非需求或方案。PRD、技术方案描述的是目标，本文描述的是"代码现在长什么样"；二者有差异时以本文为准，差异见第 9 节。
> **验证**：本地 `node --test tests/*.js` 共 **70 项通过 / 0 失败**。**真机、微信云端联调、部署均未执行**，本地通过不代表线上可用。
> **状态**：工作区有大量未提交改动（18 个已跟踪文件 + 未跟踪目录），本文基于当前工作区内容，非某个 git 提交。

---

## 1. 系统总览

原生微信小程序 + 云开发（云函数 / 云数据库 / 云存储），无构建框架。

| 层 | 组成 |
|---|---|
| 视图 | 8 个页面、1 个自定义组件，3 个 Tab（首页 / 日历 / 我的） |
| 逻辑工具 | `utils/api.js`（familyService / login 调用封装）、`utils/schedule.js`（scheduleService 调用封装 + 北京时间）、`utils/auth.js`（登录态缓存）、`utils/constants.js`（色板 / 状态 / 缓存键） |
| 云函数 | `login`（身份）、`familyService`（家庭与成员）、`scheduleService`（家庭事项 + 通知 + 分享） |
| 数据 | `co_family`、`co_member` + 5 个事项集合；另有 8 个 `dish_*` 集合仅备字段、代码未使用 |
| 测试 | 6 个 Node 测试文件，70 项，纯逻辑层，不依赖微信运行时 |

导航结构：`app.json` 中 `tabBar` 三项 —— 首页 `pages/home/home`、日历 `pages/schedule/week`、我的 `pages/my/my`。全局标题「我的家」，暖白底 `#f5f0e6`。

---

## 2. 页面清单

| 页面 | 路径 | 角色 | 关键能力 |
|---|---|---|---|
| 身份引导 | `pages/identity` | 入口 | 静默登录三态分流：有家庭→首页；被移除→提示可重建/加入；全新→创建/加入表单。创建带 requestId 幂等 |
| 首页 | `pages/home/home` | Tab | 家庭名 + 家庭切换；「今天的事项」概览（条数、最近待办）；「我的待处理」三分组；点菜仍在占位 |
| 日历 | `pages/schedule/week` | Tab | 月视图 + 当月待办日期圆点 + 选中日待办列表；支持旧版云函数降级（按日查询生成圆点） |
| 事项列表 / 详情 | `pages/schedule/schedule` | 二级 | 按日列表、详情抽屉、变更记录、清单勾选、负责人确认/交接、分享入口。可从待处理 / 通知 / 日历直达详情 |
| 新增 / 编辑 | `pages/schedule/edit` | 二级 | 一屏表单；必填校验、字数限制、历史地点、负责人选择、确认开关、每周重复；版本冲突与"结果待确认"处理 |
| 只读分享页 | `pages/schedule/readonly` | 访客 | 凭 `token` / `scene` 读取绑定日期，仅展示，无任何写入口 |
| 分享图片 | `pages/schedule/share` | 二级 | 客户端 canvas 绘制竖版图片，2 条/张分页，保存到相册 |
| 我的 | `pages/my/my` | Tab | 成员 / 邀请 / 设置三个面板；改名（30 天冷却）、管理员移交、邀请码刷新、移除成员、解散；头像昵称编辑 |

自定义组件：`components/family-switcher` —— 家庭切换弹层，首页与我的页共用。

---

## 3. 云函数接口

统一约定：成功直接返回业务对象，失败返回 `{ error: { code, message } }`；`openid` 一律来自 `cloud.getWXContext().OPENID`，不接受前端传参。

### 3.1 login（无 action）

静默登录 + 多家庭身份识别。输入可选 `currentFamilyId`（沿用有效值，否则取第一个）。

返回：`{ member, families[], currentFamilyId, status, error? }`。
`status` 三态：`ok`（有家庭）/ `removed`（全部被移除）/ `unknown`（全新或无 openid）。含孤儿成员兜底清理：有 active 成员但家庭已删时，将成员置 removed。

### 3.2 familyService（action 分发，12 个）

| action | 关键入参 | 说明 |
|---|---|---|
| `createFamily` | `name`, `requestId` | 事务：建家庭 + 建 admin 成员；带内容审核 |
| `joinFamily` | `inviteCode` | 校验邀请码与有效期；同家庭拒绝重复加入；被移除者复用记录重新激活并重新分色 |
| `getFamilies` | — | 当前用户全部 active 家庭 |
| `getFamily` | `familyId` | 家庭信息 + 成员列表 |
| `listMembers` | `familyId` | active 成员 |
| `removeMember` | `familyId`, `targetOpenid` | 事务：置 removed + 刷新邀请码 + `shareEpoch++`（旧分享失效） |
| `refreshInvite` | `familyId` | admin 专用，刷新邀请码 |
| `updateAvatar` | `fileID` | 按 openid 跨家庭更新，校验 fileID 归属，删旧图 |
| `updateProfile` | `nickName` | 昵称，内容审核后跨家庭更新 |
| `renameFamily` | `familyId`, name | admin 专用，30 天冷却，内容审核 |
| `transferAdmin` | `familyId`, `memberId` | admin 专用，事务内两人角色与 ownerOpenid 一起切换 |
| `dissolveFamily` | `familyId` | 两阶段：先标记 `dissolving` 并 `shareEpoch++`，再由定时任务分批清理 |

### 3.3 scheduleService（action 分发）

**读接口**

| action | 入参 | 返回 |
|---|---|---|
| `listByDate` | `date`, `cursor?`, `limit?` | `items`, `nextCursor`, `serverTime`；游标绑定家庭+日期，同时间按 `_id` 稳定排序 |
| `listMyPending` | — | `items[]`（含 `group`: confirm / handoff / owned），跨日期 |
| `listMonthPendingDates` | `month` | `dates[]`，当月有待办日期，用于日历圆点 |
| `getDetail` | `scheduleId`, `pendingGroup?` | `item`, `permissions`；待处理入口可校验分组是否变化 |
| `listEvents` | `scheduleId`, `cursor?` | 变更记录，倒序分页 |
| `listRecentPlaces` | — | 最近 10 个去重地点 |
| `notificationConfig` | — | `templateId`（订阅模板 ID，来自环境变量） |
| `getSharedByToken` | `token`, `cursor?` | 访客读当日日程，**唯一不校验家庭成员关系**的接口 |

**写接口**（均在事务内，`requestId` 幂等 + `expectedVersion` 乐观锁）

`create` / `update` / `setStatus` / `delete`（软删除）/ `confirmOwner` / `requestHandoff` / `acceptHandoff` / `declineHandoff` / `withdrawHandoff` / `addChecklistItem` / `setChecklistItem` / `renameChecklistItem` / `deleteChecklistItem`。

**分享接口**：`createShareToken`（生成 token）、`generateShareCode`（小程序码，代码保留但当前分享流程不调用）。

**定时触发**：`scheduleMaintenance`（每分钟，`config.json` 触发器），补偿发送失败的通知、推进解散清理。

### 3.4 错误码（代码实际使用）

`BAD_PARAM`、`NOT_MEMBER`、`NO_PERMISSION`、`FAMILY_NOT_FOUND`、`FAMILY_DISSOLVING`、`NOT_FOUND`、`VERSION_CONFLICT`、`IDEMPOTENCY_CONFLICT`、`SHARE_INVALID`、`EMPTY_DAY`、`HANDOFF_REQUIRED`、`HANDOFF_PENDING`、`HANDOFF_UNAVAILABLE`、`PENDING_CHANGED`、`TEXT_RISK`、`CONTENT_CHECK_UNAVAILABLE`、`SHARE_CODE_FAILED`、`BAD_ACTION`、`SERVER_ERROR`。

---

## 4. 数据模型（代码实际读写）

| 集合 | 用途 | 关键字段 |
|---|---|---|
| `co_family` | 家庭 | `name`, `ownerOpenid`, `inviteCode`, `inviteExpireAt`, `status`(active/dissolving), `shareEpoch`, `mutationVersion`, `lastRenamedAt`, `createdAt` |
| `co_member` | 成员 | `familyId`, `openid`, `role`(admin/member), `color`, `status`(active/removed), `joinedAt`, `nickName`, `avatarUrl` |
| `co_schedule` | 事项 | `familyId`, `date`, `timeStart/timeEnd`, `title`, `place`, `childName`, `note`, `ownerOpenid`, `createdBy`, `status`, `requiresConfirmation`, `ownerConfirmed`, `handoff`, `checklist[]`, `version`, `repeatWeekly`, `deletedAt`, `updatedAt/updatedBy`, `createdAt` |
| `co_schedule_event` | 变更记录 | `familyId`, `scheduleId`, `actorOpenid`, `action`, `fromStatus/toStatus`, `changedFields`, `checklistChange`, `reason`, `version`, `createdAt` |
| `co_schedule_share` | 分享凭证 | `tokenHash`(存摘要，非明文), `familyId`, `date`, `createdBy`, `shareEpoch`, `expiresAt`（7 天） |
| `co_schedule_request` | 写幂等 | `_id` = hash(familyId:openid:requestId)，`payloadHash`, `result`, `createdAt` |
| `co_schedule_notify` | 通知任务 | `familyId`, `scheduleId`, `eventVersion`, `recipientOpenid`, `kind`, `status`, `attempts`, `nextAttemptAt`, `lastError` |

实体关系：`co_member.openid` 是成员身份源；`co_schedule.ownerOpenid` 指向它。`dish_*`（8 张）在 `database-init/` 中有字段文件，但代码未引用，点菜入口仅 toast「即将开放」。

---

## 5. 权限矩阵（代码实际判定，rules.js + scheduleService）

| 操作 | 普通有效成员 | 创建人 | 负责人 | 管理员 | 分享访客 |
|---|---|---|---|---|---|
| 查看 / 新增 / 分享 | 是 | 是 | 是 | 是 | 仅绑定日期 |
| 编辑 / 删除 | 否 | 是 | 否 | 是 | 否 |
| 状态变更（取消/恢复） | 否 | 是 | 是 | 是 | 否 |
| 标记完成 | 否 | 是 | 开启确认时仅"已确认的当前负责人"；未开启时负责人或创建人 | 是 | 否 |
| 确认负责 / 发起换人 / 答复 | — | 是 | 是（按状态） | 是 | 否 |
| 清单增改勾选 | 是 | 是 | 是 | 是 | 否 |

要点：角色权限取并集；所有写操作要求 `active` 成员身份；家族管理（改名/移交/移除/解散/刷新邀请码）仅 admin；`getSharedByToken` 是唯一无成员校验的入口，但**云端按 token + shareEpoch 二次校验**，且返回字段经白名单 `publicItem` 过滤，不含 openid、备注、邀请码、内部日志或其他日期。

---

## 6. 关键实现机制

| 机制 | 实现 |
|---|---|
| 身份归属校验 | 云函数入口 `context()` 校验家庭存在、非 dissolving、调用者为 active 成员；写事务内**重新读取**家庭与成员，防止事务外旧权限交错 |
| 并发安全 | `expectedVersion` 条件更新 → 版本不一致返回 `VERSION_CONFLICT`；所有家庭成员写操作递增 `co_family.mutationVersion`，与移除/解散/改名共用冲突协调点 |
| 写幂等 | `requestId` 经 hash 定位 `co_schedule_request`；相同请求直接返回原结果，内容不一致返回 `IDEMPOTENCY_CONFLICT`。前端超时保留同一 requestId |
| 内容安全 | 家庭名/昵称走 `msgSecCheck`（scene 1）；事项标题/地点/孩子姓名/备注及清单名走 `msgSecCheck`（scene 2, version 2）。仅明确 `pass` 才写入，接口异常返回 `CONTENT_CHECK_UNAVAILABLE` 并保留草稿 |
| 加载结果未知 | 网络异常时前端保留 requestId 与草稿，提供"确认上次结果"入口，避免重复创建 |
| 通知 | 与业务写入在**同一事务**落 `co_schedule_notify`；发送失败不回滚业务。接收人去重并排除操作者；发送前重新核验家庭与收件人 active 状态。模板 ID / 字段映射来自环境变量，未配置则标记 unavailable 并提示"部分家人未收到通知" |
| 通知重试 | 一次性订阅；明确临时错误（-1 / 45009）按 1/5/30 分钟重试，最多 3 次；超过 5 分钟的 sending 标 unknown 不自动重发（避免重复送达）；后台任务只做补偿，无每日定时提醒 |
| 分享 | token = 24 字节随机数 base64url（32 字符），只存 SHA-256 摘要；7 天过期；成员移除/解散递增 `shareEpoch` 一次撤销全家庭旧链接；查询前后两次校验token；首页无日程返回 `EMPTY_DAY` |
| 分享图片 | **纯客户端 canvas** 绘制，2 条/张、超长自动拆页、含姓名/门牌/负责人/状态/生成时间。不依赖 token、小程序码或云函数；`generateShareCode` 接口仅保留。个人主体未认证时小程序码报错 85412 |
| 负责人交接 | `handoff{targetOpenid, requestedBy, joinedAt}`；重新加入不能恢复旧邀请；接受才换人，状态保持待处理；`joinedAt` 用于识别旧关系邀请 |
| 视图竞态 | 页面用递增 `seq` + `familyId` 双重校验，丢弃迟到响应；切换家庭/日期清空列表与分享状态 |
| 时间口径 | 业务日期按北京时间（+8h）计算；日期 `YYYY-MM-DD`、时间 `HH:mm`；服务端时间用于展示，客户端不决定时间戳 |

---

## 7. 部署配置（代码声明，尚未成功执行）

- 云函数权限（`scheduleService/config.json`）：`subscribeMessage.send`、`wxacode.getUnlimited`、`security.msgSecCheck`。
- 定时触发器 `scheduleMaintenance`：`0 */1 * * * * *`（每分钟）。
- 环境变量：`SCHEDULE_TEMPLATE_ID`（订阅模板）、`SCHEDULE_TEMPLATE_FIELDS`（如 `{"title":"thing1","time":"time2","place":"thing3"}`）、`SCHEDULE_MESSAGE_STATE`（formal/trial）。
- 集合与索引的完整清单见 `schedule-deployment.md`。`database-init/` 仅有 `co_family`/`co_member` 与 `dish_*` 的字段文件，**5 个事项集合无初始化文件**。
- 已知阻塞（来自既有联调记录）：云函数上传曾报 41002、CloudBase CLI 返回 AUTH_FAILED；`co_schedule` 复合索引未建全。均待重试验证。

---

## 8. 测试现状

| 文件 | 覆盖 |
|---|---|
| `tests/family-service.test.js` | 家庭创建/加入/移除/移交/解散等逻辑 |
| `tests/family-ui.test.js` | 身份与首页/我的页面逻辑 |
| `tests/schedule-service.test.js` | 事项写权限、并发、幂等、通知、分享白名单等 |
| `tests/schedule-ui.test.js` | 日程/编辑/日历页面逻辑 |
| `tests/schedule-image.test.js` | 分享图片绘制逻辑 |
| `tests/schedule.test.js` | 工具函数（北京时间、shift） |

`node --test tests/*.js` → **70 通过 / 0 失败**。这些是 Node 层逻辑断言，**不覆盖**微信运行时、数据库事务真实行为、真机 UI 与双账号场景。

---

## 9. 代码与现有文档的偏差（重点）

| # | 文档说法 | 代码实际 | 处理建议 |
|---|---|---|---|
| 1 | PRD v0.2/v0.3 多处写"入口在主页卡片、不新增 Tab、tabBar 两项" | `app.json` 为**三项 Tab**（首页/日历/我的），新增日历 Tab；首页仍有事项卡片入口 | 更新 PRD/设计稿口径，说明日历为二级入口之外的独立 Tab |
| 2 | 技术方案写"实现方案、未实现、未联调" | 日程与事项功能**已实现**并通过 70 项本地测试 | 文档状态改为"已实现，待云端/真机验收" |
| 3 | 技术方案写"通知发送"，PRD v0.2 要求"指定负责人即推送" | 代码为一次性订阅、接收人**自行授权**、未配置模板则降级提示 | 以此为准；需在真机验证授权与发送链路 |
| 4 | 技术方案写"H5/图片分享"，PRD v0.2 图⑤含小程序码 | 已改为**纯客户端 canvas 图片，不含码**；`generateShareCode` 仅保留接口 | 更新设计稿分享图；个人主体认证前不可用码 |
| 5 | 技术方案写"解散为两阶段"，v0.2 写"事务原子删除" | 代码为两阶段 + 定时清理（`dissolving` 状态） | 以技术方案 v0.1 / 本文为准 |
| 6 | PRD v0.2 数据结构仅 `co_schedule` + `co_schedule_share` | 实际有 5 个事项集合（+ event/request/notify） | 以本文第 4 节为准 |
| 7 | 文档写 `checkText()` 为"本期直通"的空实现 | `familyService` 已接入真实 `msgSecCheck` v2 | 更新技术债清单，此项已还 |
| 8 | PRD v0.2 写"儿童姓名必填/负责人指定" | 现状：孩子姓名选填、负责人可选、需开启确认才必选 | 以 PRD v0.3 第 12 节与本文为准 |
| 9 | PRD v0.2 写"主页日程卡片、tabBar 两项" | 首页同时有「今天的事项」和「我的待处理」，日历独立 Tab | 以代码为准 |

---

## 10. 未落地 / 待验证清单

1. **部署未成功**：云函数上传 41002、CLI AUTH_FAILED 待重试；事项集合与索引待在云端创建。
2. **真机与双账号验收未执行**：通知授权与送达、只读链接、图片保存、跨账号共享、解散清理均无线上证据。
3. **通知模板未配置**：未填 `SCHEDULE_TEMPLATE_ID` 时功能降级，需管理员在云环境配置真实模板。
4. **小程序码不可用**：个人主体未认证报 85412，当前分享图片已不依赖码。
5. **点菜未实现**：`dish_*` 仅字段文件，`gotoDish()` 仅 toast。
6. **文档未归档**：本说明、PRD v0.3、技术方案等尚未上传资料库（上传会改动资料库，需确认后执行）。

---

*生成日期：2026-12-01。依据：当前工作区源码 + `node --test tests/*.js`（70/70）。本文为代码事实快照，代码变更后需同步更新。*
