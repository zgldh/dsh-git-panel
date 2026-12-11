# dsh-git-panel

English | [中文](#中文说明)

A Git view for the [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) Web GUI. It is a per-Session **Git** tab next to **Chat** and **Trajectory**, working on that Session's directory and nested repositories.

## Features

- **Source control**: stage/unstage files or groups, commit with `Ctrl/Cmd+Enter`, switch branches, see ahead/behind, refresh, view file diffs.
- **Commit graph**: fixed lanes with straight lines and short diagonals for merges; a new branch uses the leftmost free column. Commits are ordered by commit date, and scrolling to the bottom loads the next page. Ref chips use the lane colour; rows show the current branch plus `+N`.
- **Branch filter**: the toolbar defaults to `全部` (all refs) or one branch, grouped into main, development, other local and remote. Typing filters; `Enter` applies, `Ctrl+Enter` checks out the highlighted local branch, `Esc` closes. Filtering leaves the working tree alone; the arrow on a local row is the checkout action.
- **Commit detail**: click a row for author, local time, full hash with copy, parents, refs and changed files. A file opens its diff in the right Sidebar, and lanes continue beside the detail.
- **Sidebar diff**: review-tab layout with syntax highlighting, old/new line numbers, gutters, hunk headers, split/unified, wrap, and "open the whole file". The tab address includes repository, commit and file, so tabs are per file and restore after a reload.
- **Binary previews**: old and new images, audio and video render in their native viewer, side by side or stacked. Images share one zoom and scroll position. Sides above `mediaMaxBytes` show their size.
- **Layout**: drag the graph, author and time columns or the pane divider; double-click resets. The view fills the column height, and the repository picker probes one level when expanded.
- **Session state**: restores repository, draft, open tab and file, expanded commit and scroll positions. The AI menu, review shortcut and "Explain this commit" fill an editable prompt without sending it or writing to Git.
- Bilingual UI; theme follows the host.

## Screenshots

![Commit graph with an expanded commit detail](screenshots/overview-dark.png)

![Branch filter popover](screenshots/branch-filter-dark.png)

![Commit-file diff in the right Sidebar](screenshots/diff-split-dark.png)

## Install

Requires a **Web** profile and `dsh >= 0.2.1-rc.3 < 0.3.0` (`engines.dsh`).

```sh
dsh plugin --profile web add github:zgldh/dsh-git-panel
```

Or open **Plugins**, add the repository as a bundle, and enable **Git Panel**.

**Plugin index**: add this URL under **Plugins → Discover → Add index source**, then search **Git Panel**:

```
https://raw.githubusercontent.com/zgldh/dsh-git-panel/main/index.json
```

The index pins a commit, so the installed code matches this README.

Upgrading from 1.x: `includeAllRefs` was removed. The graph shows all refs and the branch selector controls the scope.

Local development:

```sh
git clone https://github.com/zgldh/dsh-git-panel
dsh plugin --profile web add link:/path/to/dsh-git-panel
```

Restart `dsh web` after changing the host half; client changes show on refresh.

## Configuration

Edit the `git-panel` row in your profile patch (or `cordis.patch.yml`):

| Key | Default | Meaning |
| --- | --- | --- |
| `logLimit` | `80` | Commits per history page (10–300). |
| `commitFilesLimit` | `500` | Files in a commit detail (50–5000). |
| `browseLimit` | `200` | Subdirectories per picker level (1–10000). |
| `skipDirectories` | build/dependency names | Names skipped by the picker. |
| `gitTimeoutMs` | `20000` | Timeout per Git command. |
| `diffMaxChars` | `200000` | Maximum characters per diff. |
| `mediaMaxBytes` | `33554432` | Maximum bytes per preview side (1 KiB–128 MiB). |
| `signCommits` | `false` | Commit with `--no-gpg-sign`. |
| `allowRoots` | empty | Repository roots must be under these directories when set. |

## How it works

- **Host** `index.js`: one authenticated `POST /api/git-ui` route. Resolves the repository root, runs Git with an argument array, validates paths, and probes one picker level per request.
- **Client** `client.js`: registers the `conversation.view` slot (`id: 'git'`, order 20), reads the Session directory, and renders with React without a build step.
- **Paging**: `log` takes a page size, offset and optional branch scope, follows the same date-ordered sequence, and reads one extra commit for `hasMore`; the client appends near the bottom.
- **Binary previews**: `blob` reads one side (commit, first parent, HEAD, index or working file) with `git cat-file` or `fs`, capped by `mediaMaxBytes`. The client renders blob URLs as `<img>`, `<audio>` or `<video>`, stacked below 520 px.
- **Diff tab**: a resource type registered with `ctx.sidebarRightTabs` (`dsh-resource://git-commit-diff/…`), keyed body and title slots, opened with `openResource`.

## Limitations

- Local operations only: no push/pull/fetch, discard, stash or merge-conflict resolution.
- Branch switch lists local branches and shows Git errors verbatim. The graph filter can show remote-tracking branches that are already fetched.
- The graph draws at most 10 lanes; stable columns can leave gaps.
- The picker lists a directory when it may contain repositories, so an empty level can appear.
- Merge details compare against the first parent.
- The commit-file diff needs the right Sidebar; otherwise the inline patch is used.
- Binary previews depend on browser codecs; sides above `mediaMaxBytes` show size only.
- Column widths and diff layout live in `localStorage`; view memory is per Session and browser tab.
- AI is fill-only; commit-message generation is not implemented.

## Development

```sh
npm test                              # Host tests + bundle checks
node scripts/build-index.mjs          # rebuild index.json
node scripts/build-index.mjs --check  # fail when index.json is stale
```

`scripts/build-index.mjs` validates its output with `@deepseek-ai/dsh-plugin-market-index` when installed (CI installs it). The workflow rebuilds `index.json` after each push to `main`.

## License

[MIT](LICENSE) © 2026 zgldh

---

## 中文说明

DeepSeek Harness（DSH）Web GUI 的 Git 视图。它是会话里的一个 **Git** 标签，放在「对话」「轨迹」旁边，按当前会话的目录工作，也能切到目录下嵌套的仓库。

### 功能

- **源代码管理**：暂存/取消暂存单个文件或整组，`Ctrl/Cmd+Enter` 提交，切换分支，查看领先/落后数，刷新，查看文件 diff。
- **提交图**：固定泳道、直线，合并/汇入是短斜线，新分支占用最左侧空列。提交按提交时间排序，滚动到底部自动加载下一页。分支/标签底色取自所在泳道，一行显示当前分支加 `+N`。
- **分支过滤**：工具栏默认「全部」（所有 refs），也可以只看一个分支，按主分支、开发分支、其他本地分支、远程分支分组。输入即过滤，`Enter` 应用，`Ctrl+Enter` 切换到高亮的本地分支，`Esc` 关闭。过滤不改工作区；本地分支行右侧的箭头才是切换。
- **行内提交详情**：点行展开作者、本地时间、完整 hash（可复制）、父提交、refs 和改动文件。点文件在右侧栏打开 diff，展开区旁的泳道保持连续。
- **右侧栏 diff**：沿用变更评审布局：语法高亮、旧/新行号、增删边标、hunk 头、左右/单栏对比、自动换行，以及「打开整个文件」。标签地址包含仓库、提交和文件，按文件复用标签，刷新后恢复。
- **二进制预览**：新旧图片、音频、视频用原生查看器显示，左右并排或上下堆叠。图片共用一个缩放比例和滚动位置；超过 `mediaMaxBytes` 的一侧只显示大小。
- **布局**：图列、作者列、时间列和分栏线可拖动，双击复位。视图占满列高，仓库选择器展开时才探测下一层。
- **会话状态**：恢复仓库、草稿、标签和文件、展开的提交、滚动位置。AI 菜单、评审快捷键和「解释这次提交」只把 prompt 填入输入框，不发送，也不写 Git。
- 中英双语，主题跟随宿主。

### 截图

![带展开提交详情的提交图](screenshots/overview-dark.png)

![分支过滤下拉](screenshots/branch-filter-dark.png)

![右侧栏里的提交文件 diff](screenshots/diff-split-dark.png)

### 安装

需要 **Web** profile，`dsh >= 0.2.1-rc.3 < 0.3.0`（`package.json` 的 `engines.dsh`）。

```sh
dsh plugin --profile web add github:zgldh/dsh-git-panel
```

也可以打开 **插件**，把仓库添加为 bundle，再启用 **Git 面板**。

**插件索引**：在 **插件 → Discover → 添加索引源** 里添加下面的 URL，然后搜索 **Git 面板**：

```
https://raw.githubusercontent.com/zgldh/dsh-git-panel/main/index.json
```

索引固定到具体 commit，装到的代码和这份 README 一致。

从 1.x 升级：`includeAllRefs` 已移除，提交图显示全部 refs，范围由分支选择器控制。

本地开发：

```sh
git clone https://github.com/zgldh/dsh-git-panel
dsh plugin --profile web add link:/path/to/dsh-git-panel
```

改 Host 后重启 `dsh web`；只改客户端时刷新页面。

### 配置

在 profile patch（或 `cordis.patch.yml`）里改 `git-panel` 行：

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `logLimit` | `80` | 每页提交数（10–300）。 |
| `commitFilesLimit` | `500` | 提交详情里的文件数（50–5000）。 |
| `browseLimit` | `200` | 选择器每层子目录数（1–10000）。 |
| `skipDirectories` | 构建/依赖目录 | 选择器跳过的目录名。 |
| `gitTimeoutMs` | `20000` | 单条 Git 命令超时。 |
| `diffMaxChars` | `200000` | 单次 diff 最大字符数。 |
| `mediaMaxBytes` | `33554432` | 预览单侧最大字节数（1 KiB–128 MiB）。 |
| `signCommits` | `false` | 提交时带 `--no-gpg-sign`。 |
| `allowRoots` | 空 | 非空时仓库根目录必须落在这些目录下。 |

### 实现方式

- **Host** `index.js`：一条登录保护的 `POST /api/git-ui` 路由。解析仓库根目录，Git 以参数数组执行，校验路径，每个请求只探测选择器的一层。
- **Client** `client.js`：注册 `conversation.view`（`id: 'git'`，order 20），读取会话目录，用 React 渲染，无构建步骤。
- **分页**：`log` 接收每页条数、偏移量和可选分支范围，沿同一个按日期排序的序列取下一页，多读一条用于 `hasMore`；客户端接近底部时追加。
- **二进制预览**：`blob` 读取一侧（提交、第一父、HEAD、暂存区或工作区文件），用 `git cat-file` 或 `fs`，受 `mediaMaxBytes` 限制。客户端把 blob URL 渲染成 `<img>`、`<audio>` 或 `<video>`，低于 520px 时上下堆叠。
- **diff 标签**：通过 `ctx.sidebarRightTabs` 注册的 `dsh-resource://git-commit-diff/…` 资源类型，keyed body/title 槽，用 `openResource` 打开。

### 限制

- 只做本地操作：没有 push/pull/fetch、丢弃改动、stash、合并冲突处理。
- 分支切换只列本地分支，Git 报错原样显示。过滤能显示已 fetch 到本地的远程跟踪分支。
- 提交图最多画 10 条泳道；固定列可能留下空列。
- 选择器会列出可能包含仓库的目录，因此可能看到空的一层。
- 合并提交详情按第一父比较。
- 提交文件 diff 依赖右侧栏；没有右侧栏时退回行内 patch。
- 二进制预览依赖浏览器解码能力；超过 `mediaMaxBytes` 的一侧只显示大小。
- 列宽和 diff 布局存在 `localStorage`；视图记忆按会话和浏览器标签页。
- AI 只填 prompt，暂未实现生成提交信息。

### 开发与许可

```sh
npm test                              # Host 测试 + bundle 检查
node scripts/build-index.mjs          # 重建 index.json
node scripts/build-index.mjs --check  # 校验 index.json 是否过期
```

`scripts/build-index.mjs` 在安装了 `@deepseek-ai/dsh-plugin-market-index` 时会校验输出（CI 会安装）。workflow 在每次 push 到 `main` 后重建 `index.json`。

[MIT](LICENSE) © 2026 zgldh
