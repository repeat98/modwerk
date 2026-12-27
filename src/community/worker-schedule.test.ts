import { afterEach, expect, it, vi } from 'vitest'
import { runHourly } from '../../worker'
import { reportFailure } from '../../server/api'
afterEach(()=>{vi.restoreAllMocks()})
it('runs every hourly task when one fails and names the failed task',async()=>{
  const error=vi.spyOn(console,'error').mockImplementation(()=>{}),ran:string[]=[]
  const failed=await runHourly({
    first:async()=>{ran.push('first')},
    broken:async()=>{throw new Error('table is missing')},
    last:async()=>{ran.push('last')},
  })
  expect(ran).toEqual(['first','last'])
  expect(failed).toEqual(['broken'])
  expect(error).toHaveBeenCalledTimes(1)
  expect(error.mock.calls).toEqual([[{ event: 'hourly_task_failed', task: 'broken' }]])
})
it('retains the method and route group without logging identifiers, credentials or exception text',()=>{
  const error=vi.spyOn(console,'error').mockImplementation(()=>{})
  reportFailure(new Request('https://api.example.test/api/forum/threads/secret?ticket=secret',
    {method:'POST',headers:{'X-Modwerk-Developer':'secret'}}),new Error('secret'))
  reportFailure(new Request('https://api.example.test/api/secret'),new TypeError('secret'))
  expect(error.mock.calls).toEqual([
    [{ event:'request_failed', method:'POST', route:'forum', kind:'internal' }],
    [{ event:'request_failed', method:'GET', route:'other', kind:'type' }],
  ])
})
