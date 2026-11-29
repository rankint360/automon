const cObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function validateCondition(condition){
  if(condition===undefined||condition===null)return;
  if(!cObject(condition)||typeof condition.path!=='string'||condition.path.length>200||condition.path.split('.').length>12||condition.path.split('.').some(k=>['__proto__','constructor','prototype'].includes(k))||!['equals','not_equals','exists','not_exists','greater_than','less_than'].includes(condition.operator))throw Error('Use a valid condition path and supported operator.');
  if(!['exists','not_exists'].includes(condition.operator)&&!Object.hasOwn(condition,'value'))throw Error('This condition requires a value.');
  if(['greater_than','less_than'].includes(condition.operator)&&(!Number.isFinite(condition.value)||typeof condition.value!=='number'))throw Error('Numeric comparisons require a finite numeric value.');
  if(JSON.stringify(condition).length>2000)throw Error('Condition exceeds 2 KB.');
}
export function conditionMatches(condition,input){
  validateCondition(condition);if(!condition)return true;
  let value=input,found=true;
  for(const key of condition.path?condition.path.split('.'):[]){if(value===null||typeof value!=='object'||!Object.hasOwn(value,key)){found=false;break;}value=value[key];}
  if(condition.operator==='exists')return found;
  if(condition.operator==='not_exists')return !found;
  if(!found)return false;
  if(condition.operator==='equals')return JSON.stringify(value)===JSON.stringify(condition.value);
  if(condition.operator==='not_equals')return JSON.stringify(value)!==JSON.stringify(condition.value);
  return typeof value==='number'&&Number.isFinite(value)&&(condition.operator==='greater_than'?value>condition.value:value<condition.value);
}
