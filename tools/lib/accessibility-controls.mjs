// Chromium computes names from labels, aria-labelledby and native semantics,
// and omits closed disclosure descendants from the exposed tree.
export async function accessibilityControls(page) {
  const session = await page.context().newCDPSession(page);
  try {
    const {nodes} = await session.send('Accessibility.getFullAXTree');
    const roles = new Set(['button','link','textbox','searchbox','combobox','checkbox','radio','slider','switch','DisclosureTriangle','spinbutton']);
    const available = nodes.filter(n => !n.ignored && roles.has(n.role?.value));
    const unnamed = await Promise.all(available.filter(n=>!n.name?.value?.trim()).map(async n=>{
      if (!n.backendDOMNodeId) return {role:n.role.value, node:null};
      const {node} = await session.send('DOM.describeNode',{backendNodeId:n.backendDOMNodeId,depth:0});
      const attrs = node.attributes ?? [];
      const attribute = name => {
        for (let i=0;i<attrs.length;i+=2) if (attrs[i]===name) return attrs[i+1];
        return null;
      };
      return {role:n.role.value,node:node.nodeName,id:attribute('id'),classes:attribute('class')};
    }));
    return {controls:available.length, unnamed};
  } finally { await session.detach(); }
}
