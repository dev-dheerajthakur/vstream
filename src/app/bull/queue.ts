import { Queue } from "bullmq";

const testQueue = new Queue('test-queue')

async function addJob() {
  const [res1, res2] = await Promise.all([
    testQueue.add('test-job', { foo: 'bar' }),
    testQueue.add('test-job-2', { foo: 'bar-2' })
  ]);
  console.log(res1.data)
}

addJob()