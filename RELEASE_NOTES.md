# TransparentCalendar 1.2.3

## Todoist 任务接入

- 以 Todoist API v1 替换 Microsoft To Do：在设置 → 日程与任务中连接个人 API Token，并选择同步项目（包括收件箱）。
- 支持在日历中查看、创建、编辑、完成任务，并恢复本应用近期记录的普通已完成任务；无截止日任务显示在今天，不产生日期标记。
- 保留循环任务规则和原始截止时间；修改循环规则请使用 Todoist 本身。
- 使用系统凭据保护加密保存 Token；同步失败保留上次缓存并显示连接状态。
- 旧 Microsoft To Do 新建任务目标回退至本地；不迁移或删除任何远程任务。Outlook 日历、ICS 和本地记录不受影响。
- 更新 Microsoft 授权范围、中英文使用说明和自动化回归测试。

## Release

The Todoist integration replaces Microsoft To Do while retaining Outlook calendars, ICS and local tasks. It adds project selection, task creation, editing, completion, reopening of recent app-recorded ordinary completions, encrypted credentials and offline caching. Existing Microsoft To Do tasks remain untouched.

This release uses a new version number and never overwrites an existing release or tag.
