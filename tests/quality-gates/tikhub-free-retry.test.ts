import test from "node:test"
import assert from "node:assert/strict"
import { keepSuccessful, retryFree400 } from "../../lib/tikhub-free-retry.ts"

const fail = (status: number) => Object.assign(new Error(`TikHub ${status}`), { status })

test("400(요금 없음)은 다시 시도해서 성공한다", async () => {
  let n = 0
  assert.equal(await retryFree400(async () => { if (++n < 3) throw fail(400); return "ok" }, 3, 0), "ok")
  assert.equal(n, 3)
})

test("400이 계속되면 정한 횟수에서 멈춘다", async () => {
  let n = 0
  await assert.rejects(retryFree400(async () => { n++; throw fail(400) }, 3, 0), /400/)
  assert.equal(n, 3)
})

test("키·잔액·서버 오류는 한 번만 요청한다", async () => {
  for (const status of [401, 402, 403, 429, 500]) {
    let n = 0
    await assert.rejects(retryFree400(async () => { n++; throw fail(status) }, 3, 0))
    assert.equal(n, 1, String(status))
  }
})

test("한 플랫폼이 실패해도 나머지 결과는 남고, 전부 실패하면 오류를 알린다", async () => {
  const seen: unknown[] = []
  assert.deepEqual(await keepSuccessful([Promise.resolve(1), Promise.reject(fail(400)), Promise.resolve(3)], (e) => seen.push(e)), [1, 3])
  assert.equal(seen.length, 1)
  await assert.rejects(keepSuccessful([Promise.reject(fail(402)), Promise.reject(fail(400))]), /402/)
})
