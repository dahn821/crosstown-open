// A draggable route sheet leaves the street map available while comparing trips.
import {mapFramePadding} from './map-framing.mjs';
import {attachSheetGestures} from './sheet-gestures.mjs';
export function attachMobileLayout({map,onFit}){
  const media=matchMedia('(max-width:700px)'),card=document.querySelector('#results-card');
  const grip=card.querySelector('.sheet-grip'),toggle=card.querySelector('[data-action="sheet-size"]');
  const mapToggle=document.querySelector('[data-action="map-view"]');
  let snap='peek';
  function points(){
    const style=getComputedStyle(card),safe=parseFloat(style.paddingBottom)||0;
    const bottom=parseFloat(style.bottom)||0;
    const navigation=card.dataset.content==='navigation';
    const preview=card.dataset.content==='preview'||card.dataset.content==='place';
    const top=preview?Math.max(78,innerHeight*.12):
      document.querySelector(navigation?'#navigation-prompt':'.search-card').getBoundingClientRect().bottom+12;
    const full=Math.max(200,innerHeight-top-bottom);
    const peek=navigation?152:preview?232:128;
    return {peek:peek+safe,half:Math.min(full,Math.max(280,innerHeight*(preview ? .49 : .43))),full};
  }
  function setSnap(value){
    snap=value;card.dataset.sheetState=value;card.classList.remove('collapsed');
    card.style.removeProperty('--drag-height');card.removeAttribute('data-dragging');
    const expanded=value!=='peek';
    grip.setAttribute('aria-expanded',String(expanded));
    grip.setAttribute('aria-label',expanded?'Collapse routes to see more map':'Show route options');
    toggle.setAttribute('aria-label',value==='full'?'Reduce route list':'Expand route list');
    mapToggle.setAttribute('aria-pressed',String(!expanded));
    mapToggle.querySelector('span').textContent=expanded?'Show map':'Show routes';
    mapToggle.setAttribute('aria-label',expanded?'Show more map':'Show route options');
    if(media.matches)card.style.setProperty('--sheet-height',points()[value]+'px');
    else card.style.removeProperty('--sheet-height');
  }
  grip.addEventListener('click',event=>{
    event.stopPropagation();
    setSnap(snap==='peek'?'half':'peek');
  });
  toggle.addEventListener('click',()=>setSnap(snap==='full'?'half':'full'));
  mapToggle.addEventListener('click',()=>{setSnap(snap==='peek'?'half':'peek');if(snap==='peek')onFit();});
  const gestures=attachSheetGestures({card,isMobile:()=>media.matches,getPoints:points,getSnap:()=>snap,setSnap});
  map.on('dragstart quickzoomstart rotatestart',()=>{if(media.matches&&card.dataset.content!=='navigation'){gestures.cancel();setSnap('peek');}});
  new ResizeObserver(()=>{
    document.documentElement.style.setProperty('--results-height',card.getBoundingClientRect().height+'px');
    onFit();
  }).observe(card);
  const search=document.querySelector('.search-card');
  new ResizeObserver(()=>onFit()).observe(search);
  const resize=()=>{gestures.cancel();setSnap(snap);};media.addEventListener('change',resize);window.addEventListener('resize',resize);
  setSnap('peek');
  return {canFit:()=>!media.matches||snap!=='full',showRoutes:()=>{if(media.matches&&!card.hasAttribute('data-dragging'))setSnap('half');},showPlace:()=>{if(media.matches)setSnap('half');},showMap:()=>{if(media.matches)setSnap('peek');},showNavigation:()=>{if(media.matches)setSnap('peek');},resizeJourney(){if(media.matches)setSnap(snap==='full'?'half':'full');},fitPadding(){
    const bounds=map.getContainer().getBoundingClientRect();
    const visible=selector=>{
      const node=document.querySelector(selector);
      return node?.getClientRects().length&&getComputedStyle(node).visibility!=='hidden'?node.getBoundingClientRect():null;
    };
    const top=Math.max(0,...(media.matches?['.map-tabs','.search-card','#navigation-prompt']:['.map-tabs','#navigation-prompt']).map(selector=>(visible(selector)?.bottom??bounds.top)-bounds.top));
    const sheet=visible('#results-card');
    return mapFramePadding({width:bounds.width,height:bounds.height,top,
      bottom:media.matches&&sheet?bounds.bottom-sheet.top:48,
      left:!media.matches&&sheet?sheet.right-bounds.left:0,
      right:media.matches?34:40});
  }};
}
