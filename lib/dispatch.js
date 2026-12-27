'use strict';
const {QueueClient}=require('@vercel/queue');
const {waitUntil}=require('@vercel/functions');
const {run,message}=require('./work');
const {transact}=require('./store');
const queue=new QueueClient({region:'iad1'});
const topic='archive-research';
async function deliver(task,n){
  const item=message(task);
  try{
    await queue.send(topic,item,{idempotencyKey:task.attempt,delaySeconds:Math.min(n*4,180),retentionSeconds:86400});
    return true;
  }catch{return false}
}
async function fallback(tasks){
  let index=0;
  const until=Date.now()+47000;
  async function processNext(){
    while(index<tasks.length&&Date.now()<until){
      const item=tasks[index++];
      await run(message(item)).catch(()=>{});
    }
  }
  await Promise.all([processNext(),processNext()]);
  // If the queue is temporarily unavailable, retain each accepted item for
  // redelivery. A later admin visit can also recover an interrupted attempt.
  for(;index<tasks.length;index++)await deliver(tasks[index],0);
}
async function dispatch(tasks){
  if(!tasks.length)return;
  const missed=[];
  let n=0;
  const sender=async()=>{
    while(n<tasks.length){
      const i=n++;
      if(!await deliver(tasks[i],i))missed.push(tasks[i]);
    }
  };
  await Promise.all(Array.from({length:Math.min(5,tasks.length)},sender));
  if(missed.length)waitUntil(fallback(missed));
}
async function processMessage(payload){
  if(payload?.probe&&require('./security').same(payload.probe,require('./security').sign('probe',payload.nonce||''))){
    await transact(data=>{if(data.probe?.nonce!==payload.nonce)return false;data.probe.ok=true});
    return;
  }
  await run(payload);
}
module.exports={queue,topic,dispatch,processMessage};
