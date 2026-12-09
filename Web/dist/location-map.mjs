export function attachLocationMap({map,L,source}){
  let marker,accuracy,lastPosition;
  const render=()=>{
    if(!lastPosition)return;
    const {coords,timestamp}=lastPosition;
    const point=[coords.latitude,coords.longitude],stale=Date.now()-timestamp>30000;
    const symbol=L.divIcon({className:'current-position',html:'<span></span>',iconSize:[22,22],iconAnchor:[11,11]});
    if(!marker){
      accuracy=L.circle(point,{radius:coords.accuracy,color:'#2475e8',weight:0,fillOpacity:.09,interactive:false}).addTo(map);
      marker=L.marker(point,{icon:symbol,title:'Your current location',alt:'Your current location',zIndexOffset:2000}).addTo(map);
      marker.bindTooltip('Your current location');
    }else{
      marker.setLatLng(point);
      accuracy.setLatLng(point).setRadius(coords.accuracy);
    }
    marker.getElement()?.classList.toggle('stale',stale);
    accuracy.setStyle({fillOpacity:stale ? .035 : .09});
  };
  source.subscribe(position=>{lastPosition=position;render();});
  setInterval(render,5000);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)source.pause();
    else{source.resume();render();}
  });
}
