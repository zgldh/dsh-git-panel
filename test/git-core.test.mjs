/**
 * Direct tests for the Git panel Host service. Runs outside the Harness
 * against throwaway repositories: repository resolution, status parsing,
 * diffs, index changes, commits, branch history (parents and ref labels),
 * branch switching, path validation, cascading directory browsing, and the
 * HTTP request handler.
 *
 * Usage: node test/git-core.test.mjs
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import * as path from 'node:path'

import {
  browseDirectory,
  createGitService,
  mimeForFile,
  normalizeConfig,
  normalizeFileArgument,
  parseStatus,
  readBlob,
  readLog,
} from '../index.js'

let passed = 0
const failures = []

/**
 * Run one assertion group and record its outcome.
 * @param label - test name.
 * @param body - async test body.
 */
async function test(label, body) {
  try {
    await body()
    passed += 1
    console.log(`PASS ${label}`)
  } catch (error) {
    failures.push({ label, error })
    console.error(`FAIL ${label}\n  ${error && error.stack ? error.stack.split('\n').join('\n  ') : error}`)
  }
}

/**
 * Run git synchronously, throwing on failure.
 * @param cwd - working directory.
 * @param args - git arguments.
 * @returns stdout.
 */
function git(cwd, args) {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', windowsHide: true })
}

/**
 * Run git synchronously with extra environment variables, throwing on failure.
 * @param cwd - working directory.
 * @param args - git arguments.
 * @param env - additional environment variables (author/committer dates).
 * @returns stdout.
 */
function gitEnv(cwd, args, env) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, ...env },
  })
}

/**
 * Create a commit-ready repository whose initial commit carries a fixed date.
 * @param directory - repository directory.
 * @param date - Git-accepted date string for the initial commit.
 * @returns the directory.
 */
function initDatedRepo(directory, date) {
  mkdirSync(directory, { recursive: true })
  git(directory, ['init', '--initial-branch=main'])
  git(directory, ['config', 'user.email', 'test@example.com'])
  git(directory, ['config', 'user.name', 'Test User'])
  git(directory, ['config', 'commit.gpgsign', 'false'])
  writeFileSync(path.join(directory, 'tracked.txt'), 'one\ntwo\n')
  git(directory, ['add', 'tracked.txt'])
  gitEnv(directory, ['commit', '-m', 'initial commit'], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date })
  return directory
}

/**
 * Create a commit-ready repository.
 * @param directory - repository directory.
 * @returns the directory.
 */
function initRepo(directory) {
  mkdirSync(directory, { recursive: true })
  git(directory, ['init', '--initial-branch=main'])
  git(directory, ['config', 'user.email', 'test@example.com'])
  git(directory, ['config', 'user.name', 'Test User'])
  git(directory, ['config', 'commit.gpgsign', 'false'])
  writeFileSync(path.join(directory, 'tracked.txt'), 'one\ntwo\n')
  git(directory, ['add', 'tracked.txt'])
  git(directory, ['commit', '-m', 'initial commit'])
  return directory
}

const workspace = mkdtempSync(path.join(tmpdir(), 'dsh-git-panel-'))

try {
  await test('normalizeConfig defaults and validation', () => {
    const config = normalizeConfig({})
    assert.equal(config.logLimit, 80)
    assert.equal(config.signCommits, false)
    assert.equal(config.mediaMaxBytes, 32 * 1024 * 1024)
    assert.equal(config.browseLimit, 200)
    assert.ok(config.skipDirectories.includes('node_modules'))
    assert.deepEqual(config.allowRoots, [])
    assert.throws(() => normalizeConfig({ logLimit: 1 }), /logLimit/)
    assert.throws(() => normalizeConfig({ browseLimit: 0 }), /browseLimit/)
    assert.throws(() => normalizeConfig({ browseLimit: 10001 }), /browseLimit/)
    assert.throws(() => normalizeConfig({ browseLimit: 1.5 }), /browseLimit/)
    assert.throws(() => normalizeConfig({ allowRoots: 'nope' }), /allowRoots/)
  })

  await test('browse lists only direct subdirectories with repository and drill-down flags', async () => {
    const base = path.join(workspace, 'browse-base')
    const parentRepo = initRepo(path.join(base, 'parent-repo'))
    const grandchildRepo = initRepo(path.join(parentRepo, 'grandchild-repo'))
    const plainParent = path.join(base, 'plain-with-child')
    mkdirSync(path.join(plainParent, 'child'), { recursive: true })
    mkdirSync(path.join(base, 'leaf-dir'), { recursive: true })
    mkdirSync(path.join(base, 'node_modules', 'dependency'), { recursive: true })
    initRepo(path.join(base, 'node_modules', 'hidden-repo'))
    initRepo(path.join(base, '.hidden', 'hidden-repo'))
    writeFileSync(path.join(base, 'loose-file.txt'), 'not a directory\n')
    const worktree = path.join(base, 'worktree-repo')
    git(parentRepo, ['worktree', 'add', worktree, '-b', 'worktree-branch'])

    const config = normalizeConfig({})
    const result = await browseDirectory(base, config)
    assert.equal(result.dir, path.resolve(base))
    assert.equal(result.isRepo, false)
    assert.equal(result.repoRoot, null)
    assert.equal(result.truncated, false)
    assert.deepEqual(
      result.entries.map((entry) => entry.name),
      ['parent-repo', 'plain-with-child', 'worktree-repo'],
    )
    const parentEntry = result.entries[0]
    assert.equal(parentEntry.path, path.resolve(parentRepo))
    assert.equal(parentEntry.isRepo, true)
    assert.equal(parentEntry.hasChildren, true)
    const plainEntry = result.entries[1]
    assert.equal(plainEntry.isRepo, false)
    assert.equal(plainEntry.hasChildren, true)
    const worktreeEntry = result.entries[2]
    assert.equal(worktreeEntry.path, path.resolve(worktree))
    assert.equal(worktreeEntry.isRepo, true, 'a linked worktree carries a .git file')
    assert.equal(worktreeEntry.hasChildren, false)
    assert.equal(result.entries.some((entry) => entry.name === 'node_modules'), false, 'skipDirectories must not be listed')
    assert.equal(
      result.entries.some((entry) => entry.name === path.basename(grandchildRepo)),
      false,
      'a grandchild directory must not be listed at this level',
    )
    assert.equal(result.entries.some((entry) => entry.name === 'leaf-dir'), false, 'a dead-end leaf must not be listed')

    const descent = await browseDirectory(parentRepo, config)
    assert.equal(descent.repoRoot, path.resolve(parentRepo))
    assert.equal(descent.isRepo, true)
    assert.deepEqual(
      descent.entries.map((entry) => entry.name),
      [path.basename(grandchildRepo)],
    )
    assert.equal(descent.entries[0].isRepo, true)
    assert.equal(descent.entries[0].hasChildren, false)

    const limited = await browseDirectory(base, normalizeConfig({ browseLimit: 1 }))
    assert.equal(limited.entries.length, 1)
    assert.equal(limited.truncated, true)
  })

  await test('the browse service reports the enclosing repository and sibling repositories', async () => {
    const group = path.join(workspace, 'browse-group')
    const first = initRepo(path.join(group, 'first-repo'))
    const second = initRepo(path.join(group, 'second-repo'))
    mkdirSync(path.join(first, 'src'), { recursive: true })

    const service = createGitService({})
    const listed = await service.browse(group)
    assert.equal(listed.dir, path.resolve(group))
    assert.equal(listed.repoRoot, null)
    assert.equal(listed.isRepo, false)
    assert.deepEqual(
      listed.entries.map((entry) => entry.path),
      [path.resolve(first), path.resolve(second)],
    )
    assert.equal(listed.entries.every((entry) => entry.isRepo), true)
    assert.equal(listed.entries[0].hasChildren, true, 'first-repo holds a subdirectory')
    assert.equal(listed.entries[1].hasChildren, false, 'second-repo holds no subdirectory')

    const inside = await service.browse(first)
    assert.equal(inside.repoRoot, path.resolve(first))
    assert.equal(inside.isRepo, true)
    const insideSubdirectory = await service.browse(path.join(first, 'src'))
    assert.equal(insideSubdirectory.repoRoot, path.resolve(first))
    assert.equal(insideSubdirectory.isRepo, false)
    assert.deepEqual(insideSubdirectory.entries, [])

    const response = await service.handle(
      new Request('http://127.0.0.1/api/git-ui', {
        method: 'POST',
        body: JSON.stringify({ action: 'browse', dir: group }),
      }),
    )
    const body = await response.json()
    assert.equal(body.ok, true)
    assert.equal(body.value.dir, path.resolve(group))

    await assert.rejects(() => service.browse(path.join(workspace, 'missing')), /目录不存在/)
    const notADirectory = path.join(workspace, 'not-a-directory.txt')
    writeFileSync(notADirectory, 'plain text\n')
    await assert.rejects(() => service.browse(notADirectory), /不是目录/)
  })

  await test('parseStatus handles staged, modified, deleted, untracked, and tracking records', () => {
    const parsed = parseStatus('## main...origin/main [ahead 2, behind 1]\0A  staged.txt\0 M modified.txt\0 D deleted.txt\0?? new.txt\0')
    assert.equal(parsed.branch, 'main')
    assert.equal(parsed.upstream, 'origin/main')
    assert.equal(parsed.ahead, 2)
    assert.equal(parsed.behind, 1)
    assert.deepEqual(parsed.files.map((file) => file.path), ['staged.txt', 'modified.txt', 'deleted.txt', 'new.txt'])
    assert.equal(parsed.files[0].staged, true)
    assert.equal(parsed.files[1].unstaged, true)
    assert.equal(parsed.files[3].untracked, true)
  })

  const repo = initRepo(path.join(workspace, 'repo'))
  const service = createGitService({})

  await test('a repository subdirectory resolves to the repository root', async () => {
    const nested = path.join(repo, 'src', 'nested')
    mkdirSync(nested, { recursive: true })
    assert.equal(await service.requireRepository(repo), path.resolve(repo))
    assert.equal(await service.requireRepository(nested), path.resolve(repo))
  })

  await test('a non-repository directory is reported as such', async () => {
    const plain = path.join(workspace, 'plain')
    mkdirSync(plain, { recursive: true })
    await assert.rejects(() => service.requireRepository(plain), /不是 Git 仓库/)
    await assert.rejects(() => service.requireRepository(path.join(workspace, 'missing')), /目录不存在/)
  })

  await test('status reports a clean tracked repository with its root', async () => {
    const status = await service.status(repo)
    assert.equal(status.root, path.resolve(repo))
    assert.equal(status.branch, 'main')
    assert.equal(status.detached, false)
    assert.equal(status.files.length, 0)
  })

  await test('status exposes a modified tracked file as unstaged', async () => {
    writeFileSync(path.join(repo, 'tracked.txt'), 'one\ntwo changed\n')
    const status = await service.status(repo)
    assert.equal(status.files.length, 1)
    assert.equal(status.files[0].path, 'tracked.txt')
    assert.equal(status.files[0].unstaged, true)
    assert.equal(status.files[0].staged, false)
  })

  await test('diff returns worktree, staged, and untracked text', async () => {
    const worktree = await service.diff(repo, 'tracked.txt', false)
    assert.equal(worktree.untracked, false)
    assert.match(worktree.diff, /-two/)
    assert.match(worktree.diff, /\+two changed/)

    await service.stage(repo, ['tracked.txt'])
    const staged = await service.diff(repo, 'tracked.txt', true)
    assert.match(staged.diff, /\+two changed/)

    writeFileSync(path.join(repo, 'new-file.txt'), 'alpha\nbeta\n')
    const untracked = await service.diff(repo, 'new-file.txt', false)
    assert.equal(untracked.untracked, true)
    assert.match(untracked.diff, /^\+alpha$/m)
  })

  await test('stage, unstage, stageAll, and unstageAll move paths through the index', async () => {
    let status = await service.unstage(repo, ['tracked.txt'])
    assert.equal(status.files.find((file) => file.path === 'tracked.txt').unstaged, true)

    status = await service.stageAll(repo)
    assert.equal(status.files.every((file) => file.staged), true)
    status = await service.unstageAll(repo)
    assert.equal(status.files.every((file) => !file.staged), true)
    assert.equal(status.files.length, 2)
  })

  await test('commit creates a commit and cleans the tracked part of the tree', async () => {
    await service.stage(repo, ['tracked.txt', 'new-file.txt'])
    const result = await service.commit(repo, 'second commit')
    assert.match(result.hash, /^[0-9a-f]{40}$/)
    assert.equal(result.short.length >= 7, true)
    assert.equal(result.status.files.length, 0)
    assert.equal(result.subject, 'second commit')
  })

  await test('log returns commits, parents, and branch ref labels', async () => {
    const result = await service.log(repo, 20)
    assert.equal(result.head.branch, 'main')
    assert.equal(result.head.detached, false)
    assert.equal(result.commits.length, 2)
    assert.equal(result.commits[0].subject, 'second commit')
    assert.equal(result.commits[1].subject, 'initial commit')
    assert.deepEqual(result.commits[1].parents, [])
    assert.equal(result.commits[0].parents.length, 1)
    const refs = result.commits[0].refs
    assert.equal(refs.some((ref) => ref.name === 'main' && ref.kind === 'branch' && ref.current === true), true)
  })

  await test('log labels local, remote, and tag refs', async () => {
    const head = git(repo, ['rev-parse', 'HEAD']).trim()
    git(repo, ['branch', 'feature'])
    git(repo, ['update-ref', 'refs/remotes/origin/main', head])
    git(repo, ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'])
    git(repo, ['tag', 'v1.0'])
    git(repo, ['tag', '-a', 'v1.1', '-m', 'annotated'])
    const result = await service.log(repo, 20)
    const refs = result.commits[0].refs
    assert.equal(refs.some((ref) => ref.name === 'feature' && ref.kind === 'branch'), true)
    assert.equal(refs.some((ref) => ref.name === 'origin/main' && ref.kind === 'remote'), true)
    assert.equal(refs.some((ref) => ref.name === 'v1.0' && ref.kind === 'tag'), true)
    assert.equal(refs.some((ref) => ref.name === 'v1.1' && ref.kind === 'tag'), true)
    assert.equal(refs.some((ref) => ref.name === 'origin'), false, 'the symbolic origin/HEAD pseudo-ref must not be listed')
  })

  await test('the log shows every ref by default and one branch when scoped', async () => {
    const branchy = initRepo(path.join(workspace, 'branchy'))
    git(branchy, ['switch', '-c', 'side'])
    writeFileSync(path.join(branchy, 'side.txt'), 'side\n')
    git(branchy, ['add', 'side.txt'])
    git(branchy, ['commit', '-m', 'side commit'])
    git(branchy, ['switch', 'main'])

    const allRefs = await createGitService({}).log(branchy, 20)
    assert.equal(allRefs.commits.length, 2)
    assert.equal(allRefs.commits.some((commit) => commit.subject === 'side commit'), true)

    const mainOnly = await createGitService({}).log(branchy, 20, 0, 'main')
    assert.equal(mainOnly.commits.length, 1)
    assert.equal(mainOnly.commits[0].subject, 'initial commit')

    const sideOnly = await createGitService({}).log(branchy, 20, 0, 'side')
    assert.equal(sideOnly.commits.length, 2)
    await assert.rejects(
      () => createGitService({}).log(branchy, 20, 0, 'missing-branch'),
      /No branch or remote-tracking ref named missing-branch/,
    )
    await assert.rejects(() => createGitService({}).log(branchy, 20, 0, '--all'), /must be a branch/)
  })

  await test('the log orders commits by date across parallel branches', async () => {
    const dated = initDatedRepo(path.join(workspace, 'dated-order'), '2020-01-01T10:00:00')
    const commitAt = (subject, date) => {
      writeFileSync(path.join(dated, 'tracked.txt'), subject + '\n')
      git(dated, ['add', 'tracked.txt'])
      gitEnv(dated, ['commit', '-m', subject], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date })
    }
    git(dated, ['checkout', '--quiet', '-b', 'side'])
    commitAt('side one', '2020-01-02T10:00:00')
    commitAt('side two', '2020-01-06T10:00:00')
    git(dated, ['checkout', '--quiet', 'main'])
    commitAt('main one', '2020-01-04T10:00:00')
    commitAt('main two', '2020-01-08T10:00:00')
    const result = await createGitService({}).log(dated, 20)
    assert.deepEqual(
      result.commits.map((commit) => commit.subject),
      ['main two', 'side two', 'main one', 'side one', 'initial commit'],
    )
  })

  await test('readLog pages through history with offset and reports hasMore', async () => {
    const paged = initRepo(path.join(workspace, 'paged-log'))
    for (let index = 2; index <= 5; index += 1) {
      writeFileSync(path.join(paged, 'file.txt'), `line ${index}\n`)
      git(paged, ['add', 'file.txt'])
      git(paged, ['commit', '-m', `commit ${index}`])
    }
    const config = normalizeConfig({})
    const first = await readLog(paged, 2, 0, config)
    assert.equal(first.commits.length, 2)
    assert.equal(first.hasMore, true)
    assert.equal(first.commits[0].subject, 'commit 5')
    const second = await readLog(paged, 2, 2, config)
    assert.equal(second.commits.length, 2)
    assert.equal(second.hasMore, true)
    const third = await readLog(paged, 2, 4, config)
    assert.equal(third.commits.length, 1)
    assert.equal(third.hasMore, false)
    const hashes = [...first.commits, ...second.commits, ...third.commits].map((commit) => commit.hash)
    assert.equal(new Set(hashes).size, 5, 'pages must not overlap')
    const beyond = await readLog(paged, 2, 99, config)
    assert.equal(beyond.commits.length, 0)
    assert.equal(beyond.hasMore, false)
    assert.equal(beyond.head.branch, 'main')
    const viaService = await createGitService({}).log(paged, 2, 2)
    assert.equal(viaService.commits.length, 2)
    assert.equal(viaService.hasMore, true)
    const scopedFirst = await readLog(paged, 2, 0, config, 'main')
    assert.equal(scopedFirst.commits.length, 2)
    assert.equal(scopedFirst.commits[0].subject, 'commit 5')
    const scopedSecond = await readLog(paged, 2, 2, config, 'main')
    assert.equal(scopedSecond.commits.length, 2)
    assert.equal(scopedSecond.hasMore, true)
  })

  await test('a merge commit reports two parents', async () => {
    git(repo, ['switch', 'feature'])
    writeFileSync(path.join(repo, 'feature.txt'), 'feature\n')
    git(repo, ['add', 'feature.txt'])
    git(repo, ['commit', '-m', 'feature commit'])
    git(repo, ['switch', 'main'])
    writeFileSync(path.join(repo, 'main.txt'), 'main\n')
    git(repo, ['add', 'main.txt'])
    git(repo, ['commit', '-m', 'main commit'])
    git(repo, ['merge', '--no-ff', 'feature', '-m', 'merge feature'])
    const result = await service.log(repo, 10)
    assert.equal(result.commits[0].subject, 'merge feature')
    assert.equal(result.commits[0].parents.length, 2)
  })

  await test('commit detail reports metadata, parents, refs, and file changes', async () => {
    const head = git(repo, ['rev-parse', 'HEAD']).trim()
    const detail = await service.commitDetail(repo, head.slice(0, 7))
    assert.equal(detail.hash, head)
    assert.equal(detail.subject, 'merge feature')
    assert.equal(detail.author, 'Test User')
    assert.equal(typeof detail.time, 'number')
    assert.equal(detail.parents.length, 2)
    assert.equal(detail.refs.some((ref) => ref.name === 'main' && ref.current === true), true)
    const changed = detail.files.map((file) => file.path).sort()
    assert.deepEqual(changed, ['feature.txt'])
    assert.equal(detail.files.every((file) => file.status === 'A'), true)
    assert.equal(detail.files.every((file) => file.additions === 1 && file.deletions === 0), true)
    assert.equal(detail.truncatedFiles, false)
  })

  await test('commit detail handles a root commit against the empty tree', async () => {
    const root = git(repo, ['rev-list', '--max-parents=0', 'HEAD']).trim()
    const detail = await service.commitDetail(repo, root)
    assert.deepEqual(detail.parents, [])
    assert.equal(detail.files.some((file) => file.path === 'tracked.txt' && file.status === 'A'), true)
  })

  await test('commit patch returns one file diff and rejects unknown commits', async () => {
    const head = git(repo, ['rev-parse', 'HEAD']).trim()
    const patch = await service.commitDiff(repo, head, 'feature.txt')
    assert.match(patch.diff, /\+feature/)
    assert.equal(patch.truncated, false)
    await assert.rejects(() => service.commitDetail(repo, 'deadbeef'), /Unknown commit/)
    await assert.rejects(() => service.commitDetail(repo, 'not-a-hash'), /hexadecimal/)
  })

  await test('readBlob returns binary bytes at commits, parents, HEAD, index, and worktree', async () => {
    const mediaRepo = initRepo(path.join(workspace, 'media-repo'))
    const file = path.join(mediaRepo, 'logo.png')
    const firstBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01])
    writeFileSync(file, firstBytes)
    git(mediaRepo, ['add', 'logo.png'])
    git(mediaRepo, ['commit', '-m', 'add image'])
    const first = git(mediaRepo, ['rev-parse', 'HEAD']).trim()
    const secondBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x02, 0x03])
    writeFileSync(file, secondBytes)
    git(mediaRepo, ['add', 'logo.png'])
    git(mediaRepo, ['commit', '-m', 'update image'])
    const second = git(mediaRepo, ['rev-parse', 'HEAD']).trim()
    const config = normalizeConfig({ mediaMaxBytes: 1024 })

    assert.equal(mimeForFile('logo.png'), 'image/png')
    assert.equal(mimeForFile('clip.mp3'), 'audio/mpeg')
    assert.equal(mimeForFile('README.md'), null)

    const atCommit = await readBlob(mediaRepo, 'logo.png', { type: 'commit', hash: second }, config)
    assert.equal(atCommit.exists, true)
    assert.equal(atCommit.mime, 'image/png')
    assert.deepEqual(Buffer.from(atCommit.base64, 'base64'), secondBytes)

    const atParent = await readBlob(mediaRepo, 'logo.png', { type: 'parent', hash: second }, config)
    assert.deepEqual(Buffer.from(atParent.base64, 'base64'), firstBytes)

    const atHead = await readBlob(mediaRepo, 'logo.png', { type: 'head' }, config)
    assert.deepEqual(Buffer.from(atHead.base64, 'base64'), secondBytes)

    const worktreeBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x04])
    writeFileSync(file, worktreeBytes)
    const atIndex = await readBlob(mediaRepo, 'logo.png', { type: 'index' }, config)
    assert.deepEqual(Buffer.from(atIndex.base64, 'base64'), secondBytes)
    const atWorktree = await readBlob(mediaRepo, 'logo.png', { type: 'worktree' }, config)
    assert.deepEqual(Buffer.from(atWorktree.base64, 'base64'), worktreeBytes)

    const missing = await readBlob(mediaRepo, 'missing.png', { type: 'head' }, config)
    assert.equal(missing.exists, false)

    const parentWithoutFile = await readBlob(mediaRepo, 'logo.png', { type: 'parent', hash: first }, config)
    assert.equal(parentWithoutFile.exists, false)

    writeFileSync(file, Buffer.alloc(2048, 7))
    const oversized = await readBlob(mediaRepo, 'logo.png', { type: 'worktree' }, config)
    assert.equal(oversized.exists, true)
    assert.equal(oversized.tooLarge, true)
    assert.equal(oversized.size, 2048)

    await assert.rejects(() => readBlob(mediaRepo, 'logo.png', { type: 'nope' }, config), /rev.type/)
    await assert.rejects(() => readBlob(mediaRepo, '../outside.png', { type: 'head' }, config), /inside the repository/)
  })

  await test('branches lists local branches and switch changes the current one', async () => {
    const listed = await service.branches(repo)
    assert.deepEqual(listed.locals.sort(), ['feature', 'main'].sort())
    assert.deepEqual(listed.remotes, ['origin/main'])
    assert.equal(listed.current, 'main')

    const switched = await service.switchBranch(repo, 'feature')
    assert.equal(switched.branch, 'feature')
    assert.equal(switched.status.branch, 'feature')
    assert.equal((await service.branches(repo)).current, 'feature')
    await assert.rejects(() => service.switchBranch(repo, 'missing-branch'), /No local branch named missing-branch/)
    await service.switchBranch(repo, 'main')
  })

  await test('path validation rejects absolute and escaping paths', async () => {
    assert.equal(normalizeFileArgument('src/index.js'), 'src/index.js')
    assert.equal(normalizeFileArgument('.\\src\\index.js'), 'src/index.js')
    assert.throws(() => normalizeFileArgument('../outside.txt'), /inside the repository/)
    assert.throws(() => normalizeFileArgument(path.join(workspace, 'absolute.txt')), /relative/)
  })

  await test('allowRoots fences a repository outside the listed directories', async () => {
    const other = initRepo(path.join(workspace, 'other'))
    const fenced = createGitService({ allowRoots: [path.join(workspace, 'repo')] })
    await assert.rejects(() => fenced.status(other), /outside allowRoots/)
    await assert.rejects(() => fenced.browse(other), /outside allowRoots/)
    assert.equal((await createGitService({ allowRoots: [workspace] }).status(other)).branch, 'main')
    assert.equal((await createGitService({ allowRoots: [workspace] }).browse(other)).isRepo, true)
  })

  await test('the HTTP handler answers success and failure envelopes', async () => {
    const okResponse = await service.handle(
      new Request('http://127.0.0.1/api/git-ui', {
        method: 'POST',
        body: JSON.stringify({ action: 'status', repo }),
      }),
    )
    assert.equal(okResponse.status, 200)
    const okBody = await okResponse.json()
    assert.equal(okBody.ok, true)
    assert.equal(okBody.value.branch, 'main')

    const badJson = await service.handle(
      new Request('http://127.0.0.1/api/git-ui', { method: 'POST', body: '{not json' }),
    )
    assert.equal(badJson.status, 400)

    const badAction = await service.handle(
      new Request('http://127.0.0.1/api/git-ui', { method: 'POST', body: JSON.stringify({ action: 'nope' }) }),
    )
    const badActionBody = await badAction.json()
    assert.equal(badActionBody.ok, false)
    assert.equal(badActionBody.error.code, 'unknown_action')

    const notRepo = await service.handle(
      new Request('http://127.0.0.1/api/git-ui', {
        method: 'POST',
        body: JSON.stringify({ action: 'status', repo: path.join(workspace, 'plain') }),
      }),
    )
    const notRepoBody = await notRepo.json()
    assert.equal(notRepoBody.ok, false)
    assert.equal(notRepoBody.error.code, 'not_a_repository')
  })

  await test('an unborn repository stages, unstages, and commits', async () => {
    const unbornRepo = path.join(workspace, 'unborn')
    mkdirSync(unbornRepo, { recursive: true })
    git(unbornRepo, ['init', '--initial-branch=main'])
    git(unbornRepo, ['config', 'user.email', 'test@example.com'])
    git(unbornRepo, ['config', 'user.name', 'Test User'])
    writeFileSync(path.join(unbornRepo, 'first.txt'), 'first\n')

    const unbornStatus = await service.status(unbornRepo)
    assert.equal(unbornStatus.unborn, true)
    assert.equal(unbornStatus.branch, 'main')
    assert.equal((await service.log(unbornRepo, 5)).commits.length, 0)

    await service.stage(unbornRepo, ['first.txt'])
    await service.unstage(unbornRepo, ['first.txt'])
    const afterUnstage = await service.status(unbornRepo)
    assert.equal(afterUnstage.files[0].untracked, true)

    await service.stageAll(unbornRepo)
    const committed = await service.commit(unbornRepo, 'first commit')
    assert.equal(committed.status.unborn, false)
    assert.equal((await service.log(unbornRepo, 5)).commits.length, 1)
  })
} finally {
  rmSync(workspace, { recursive: true, force: true })
}

console.log(`\n${passed} passed, ${failures.length} failed`)
if (failures.length > 0) process.exitCode = 1
