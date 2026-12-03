// 状态文件只在完整写入后替换；损坏文件不能当成“没有发送过”。
import { readFileSync, writeFileSync, renameSync, mkdirSync, rmSync, openSync, closeSync, fsyncSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

export function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return fallback
    throw new Error(`状态文件读取失败：${file}`, { cause: error })
  }
}

export function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true })
  const temporary = `${file}.${randomUUID()}.tmp`
  let fd
  try {
    fd = openSync(temporary, 'wx', 0o600)
    writeFileSync(fd, JSON.stringify(value, null, 2) + '\n')
    fsyncSync(fd)
    closeSync(fd)
    fd = undefined
    renameSync(temporary, file)
  } finally {
    if (fd !== undefined) closeSync(fd)
    rmSync(temporary, { force: true })
  }
}

// 不自动抢占遗留锁：无法证明旧进程已停止发送时，宁可停下排查，避免重复通知。
export async function withLock(file, action) {
  mkdirSync(dirname(file), { recursive: true })
  let fd
  try {
    fd = openSync(file, 'wx', 0o600)
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`任务已在运行或存在遗留锁：${file}`)
    throw error
  }
  const cleanup = () => {
    if (fd === undefined) return
    closeSync(fd)
    fd = undefined
    rmSync(file, { force: true })
  }
  process.once('exit', cleanup)
  try {
    writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
    return await action()
  } finally {
    cleanup()
    process.removeListener('exit', cleanup)
  }
}
