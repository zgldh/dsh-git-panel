# Changelog

Notable changes to the Git panel bundle, newest first. Versions follow SemVer;
the market index pins each release to the commit that changed the package
payload, so a release tag and an index entry always describe the same code.

Each release lists what changed from the reader's side: features under `Added`,
moved or reshaped behaviour under `Changed`, corrected behaviour under `Fixed`.

## Unreleased

- Nothing yet.

## 2.4.0

### Added

- Image previews scroll in sync: moving either side horizontally or vertically
  moves the other by the same fraction of its scroll range, so a zoomed-in
  comparison stays aligned.

### Fixed

- `Ctrl/Cmd` + wheel now zooms from either the parent or the this-commit pane
  (the new pane previously fell through to the browser's page zoom).
- Zoomed images scroll inside their own panes instead of stretching the whole
  preview, restoring vertical scrolling at high zoom levels.

## 2.3.0

### Added

- Image previews now zoom, like a normal image viewer: a floating `−` / `%` /
  `+` control sits over the preview, the percentage opens fit-to-window,
  actual-size, and 25 %–800 % presets, and `Ctrl/Cmd` + wheel adjusts the same
  scale. Both sides always share one zoom factor, and images start fit to the
  pane.

## 2.2.0

### Added

- Binary files now get a native preview instead of only "binary file, changes
  cannot be shown": images render, audio and video get players, and the old and
  new versions sit side by side on a wide pane or stacked on a narrow one, each
  labelled with its commit/side and byte size.
- `mediaMaxBytes` (default 33554432) caps how large a previewed side may be; a
  larger side reports its size instead of transferring its bytes.

## 2.1.1

### Changed

- Lane colours now use the Git Graph extension's default palette (blue, magenta,
  green, orange, purple, red, cyan, pink, lime, orange-red, violet, yellow), and
  a new line takes a hue as far as possible from the lanes beside it, so two
  neighbouring lines no longer look alike.

## 2.1.0

### Added

- The commit-graph column is now resizable: drag its right edge (or use the
  arrow keys when the handle is focused) and double-click it to return to the
  width the lanes need. The width persists locally.

### Changed

- Commits are ordered by commit date (`git log --date-order`) instead of
  topological order, matching the Git Graph extension's default: commits from
  parallel branches now interleave by time instead of grouping by lane.

## 2.0.1

### Fixed

- Branch and tag chips keep their complete border around the name: the chip
  grows with its label (up to a limit) and shows an ellipsis when it still
  overflows, instead of being clipped mid-word by the row.

## 2.0.0

### Changed

- The commit graph defaults to every ref (local branches, remote-tracking
  branches, tags) instead of the checked-out branch alone.
- The branch dropdown is now a graph filter: `全部` or one branch, grouped into
  main / development / other local branches / remote-tracking branches, with a
  case-insensitive fuzzy search field. Choosing a branch only changes the graph;
  the arrow on a local row is the explicit "switch to this branch" action.
- The selector remembers its scope per Session, resets to `全部` when the
  repository changes, and falls back to `全部` when the chosen branch disappears.

### Removed

- The `includeAllRefs` configuration key; the branch selector replaces it.

## 1.4.3

### Added

- Commit-file diff tabs: an "open the whole file" button that opens the file in
  the Sidebar's built-in text preview.

## 1.4.2

### Fixed

- The split/unified toggle rotates its icon when side-by-side is active, instead
  of always showing the same orientation.

## 1.4.1

### Changed

- The expanded commit detail attaches to its row: no top border and square top
  corners, so it reads as one surface with the expanded commit.

## 1.4.0

### Added

- The commit graph loads older commits when scrolled to the bottom, with a
  loading row and a retry row.
- Commit-file diff tabs are address-driven: the repository, commit, and file are
  encoded in the tab's resource URL, so the tab restores after a page reload.

## 1.3.0

### Added

- Commit-file diffs open in the right Sidebar, mirroring the Harness review
  tab: syntax highlighting, old/new line numbers, add/delete gutters, split or
  unified layout, and line wrapping.
- The source-control pane can be dragged down to 160px.

## 1.2.1

### Fixed

- The AI toolbar glyph sits on the same centre line as its label.

## 1.2.0

### Changed

- Graph lanes keep fixed columns: continuing lines stay straight, merges and
  joins are short diagonals, and a new branch takes the leftmost free column.

## 1.1.0

### Added

- A cascading repository picker that probes one directory level at a time.
- Commit times rendered with the browser's own date and time format.
- Branch and tag labels coloured by their commit's lane.

### Fixed

- Expanded commit details keep the graph lanes running beside them.

## 1.0.1

- First market-indexed release of the bundle.
