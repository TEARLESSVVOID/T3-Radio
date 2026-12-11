// T3-Radio CPS 对接层
// CPS 本体来自参考项目（cps.js + cps.css + schema.js），本文件只负责：
//   1. 把 NUI 回调包成 CPS 需要的 post()
//   2. 把 cl_main.lua 推来的 { type:'cps', value, codeplug, zones, device } 交给 CPS
//   3. 在 CPS 页面之外追加我们的扩展页（cl_schema_ext.js）

import './cl_schema_ext.js';
import { createCps } from './cps.js';

const RESOURCE = (() => {
	try {
		return typeof GetParentResourceName === 'function' ? GetParentResourceName() : 't3-radio';
	} catch {
		return 't3-radio';
	}
})();

function post(name, body) {
	return fetch(`https://${RESOURCE}/${name}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=UTF-8' },
		body: JSON.stringify(body || {}),
	}).catch(() => null);
}

const cps = createCps({ post });

window.addEventListener('message', (event) => {
	const data = event.data;
	if (!data || data.type !== 'cps') return;
	if (data.value === true) cps.open(data);
	else cps.close();
});
