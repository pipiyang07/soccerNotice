import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { writeJson, readJson } from '../src/state.mjs'

// 父流程是真实代码；所有子任务均是临时目录中的离线替身，不接触 QQ 或生产状态。
test('编排先推送后远期；远期失败不会在下一轮重跑，也不会吞掉推送失败', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'soccer-runner-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'src'))
  const marker = (name, exit = 0) => `import {appendFileSync} from 'node:fs'; appendFileSync('order.log', '${name}\\n'); process.exit(${exit})`
  writeFileSync(join(dir, 'src/collect.mjs'), marker('collect'))
  writeFileSync(join(dir, 'src/push.mjs'), marker('push', 1))
  writeFileSync(join(dir, 'src/collect-remote.mjs'), marker('remote', 1))
  writeJson(join(dir, 'data/health.json'), { consecutiveFailures: 0 })
  const run = () => spawnSync(process.execPath, [resolve('src/run.mjs')], {
    cwd: dir, env: { PATH: process.env.PATH }, encoding: 'utf8', timeout: 10000,
  })
  assert.equal(run().status, 1)
  assert.equal(readFileSync(join(dir, 'order.log'), 'utf8'), 'collect\npush\nremote\n')
  const health = readJson(join(dir, 'data/health.json'))
  assert.ok(health.lastRemoteAttemptDate)
  assert.equal(run().status, 1)
  assert.equal(readFileSync(join(dir, 'order.log'), 'utf8'), 'collect\npush\nremote\npush\n')
})

test('进程按截止时间退出会清理锁，下次任务仍能进入', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'soccer-deadline-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const moduleUrl = new URL('../src/state.mjs', import.meta.url).href
  const code = `import {withLock} from ${JSON.stringify(moduleUrl)}; await withLock('deadline.lock', async()=>{setTimeout(()=>process.exit(1),10); await new Promise(()=>{})})`
  for (let i = 0; i < 2; i++) {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: dir, encoding: 'utf8', timeout: 5000 })
    assert.equal(result.status, 1)
    assert.equal(result.stderr, '')
  }
})
