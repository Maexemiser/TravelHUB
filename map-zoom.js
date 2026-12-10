function attachMapZoom(container,svg,onZoom = () => {}) {
  const view = svg.viewBox.baseVal;
  const base = {x:view.x,y:view.y,width:view.width,height:view.height};
  let factor = 1;
  let drag;
  let suppressClick = false;
  const toolbar = document.createElement('div');
  toolbar.className = 'map-zoom';
  toolbar.setAttribute('role','group');
  toolbar.setAttribute('aria-label','Kartenzoom');
  function button(label,symbol,action) {
    const control = document.createElement('button');
    control.type = 'button';
    control.setAttribute('aria-label',label);
    control.title = label;
    control.textContent = symbol;
    control.onclick = action;
    toolbar.append(control);
    return control;
  }
  function update(x,y) {
    const width = base.width/factor;
    const height = base.height/factor;
    const left = Math.max(base.x,Math.min(x,base.x+base.width-width));
    const top = Math.max(base.y,Math.min(y,base.y+base.height-height));
    svg.setAttribute('viewBox',[left,top,width,height].join(' '));
    container.classList.toggle('map-zoomed',factor > 1);
    minus.disabled = reset.disabled = factor === 1;
    plus.disabled = factor === 6;
    onZoom(svg.viewBox.baseVal);
  }
  function zoom(next,px=.5,py=.5) {
    const x = view.x+view.width*px;
    const y = view.y+view.height*py;
    factor = Math.min(6,Math.max(1,next));
    update(x-base.width/factor*px,y-base.height/factor*py);
  }
  const plus = button('Vergrößern','+',() => zoom(factor*1.5));
  const minus = button('Verkleinern','−',() => zoom(factor/1.5));
  const reset = button('Zoom zurücksetzen','↺',() => zoom(1));
  container.querySelector('.map-zoom')?.remove();
  container.append(toolbar);
  update(base.x,base.y);
  svg.addEventListener('wheel',event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const box = svg.getBoundingClientRect();
    zoom(factor*(event.deltaY<0?1.2:1/1.2),(event.clientX-box.left)/box.width,(event.clientY-box.top)/box.height);
  },{passive:false});
  svg.addEventListener('pointerdown',event => {
    suppressClick = false;
    if (factor === 1 || event.button !== 0 || drag) return;
    drag = {id:event.pointerId,x:event.clientX,y:event.clientY,left:view.x,top:view.y};
  });
  svg.addEventListener('pointermove',event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
    if (!suppressClick && Math.hypot(dx,dy)<5) return;
    suppressClick = true;
    svg.setPointerCapture(event.pointerId);
    const box = svg.getBoundingClientRect();
    update(drag.left-dx*view.width/box.width,drag.top-dy*view.height/box.height);
  });
  for (const event of ['pointerup','pointercancel','lostpointercapture','pointerleave']) {
    svg.addEventListener(event,e => {if (drag?.id === e.pointerId) drag=undefined;});
  }
  svg.addEventListener('click',event => {
    if (suppressClick) event.stopImmediatePropagation();
    suppressClick = false;
  },true);
}
