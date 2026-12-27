'use strict';
const {queue,processMessage}=require('../lib/dispatch');
module.exports=queue.handleNodeCallback(processMessage,{
  visibilityTimeoutSeconds:300,
  retry:(_error,metadata)=>metadata.deliveryCount>=6?{acknowledge:true}:{afterSeconds:Math.min(300,15*metadata.deliveryCount)}
});
