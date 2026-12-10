// MapLibre owns the camera and gestures. Existing Leaflet route, station and
// vehicle layers project through that camera, including their hit targets.
export function rotateScreenOffset(point,bearing=0){
  const angle=bearing*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  return {x:point.x*c-point.y*s,y:point.x*s+point.y*c};
}

export function attachVectorCamera({map,L,VectorMap,style,onReady=()=>{},onBearing=()=>{},onError=()=>{}}){
  const root=map.getContainer(),pane=map.getPane('mapPane'),home=pane.parentNode;
  const container=L.DomUtil.create('div','crosstown-vector-camera',root);
  const initial=map.getCenter(),original={},handlers=new Map(),circles=new Map();
  const methods=['setView','setZoom','setZoomAround','panTo','panBy','panInside','flyTo','flyToBounds','fitBounds','stop','invalidateSize',
    'latLngToLayerPoint','layerPointToLatLng','getBounds'];
  for(const name of methods)original[name]=map[name];
  let vector;
  try{
    vector=new VectorMap({container,style,center:[initial.lng,initial.lat],zoom:map.getZoom()-1,
      minZoom:map.getMinZoom()-1,maxZoom:map.getMaxZoom()-1,bearing:0,pitch:0,minPitch:0,maxPitch:0,
      attributionControl:false,dragRotate:true,pitchWithRotate:false,touchZoomRotate:true,touchPitch:false,
      renderWorldCopies:false,fadeDuration:0});
  }catch(error){container.remove();throw error;}
  const canvas=vector.getCanvasContainer();canvas.append(pane);
  let syncing=false,removed=false,raster=false,dragged=false,attribution='';
  const events=[],domEvents=[];
  const ll=value=>{const p=L.latLng(value);return [p.lng,p.lat];};
  const latLng=value=>L.latLng(value.lat,value.lng);
  const position=()=>L.DomUtil.getPosition(pane)||L.point(0,0);
  const duration=options=>options?.animate===false||root.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches?0:250;
  const on=(type,callback)=>{vector.on(type,callback);events.push([type,callback]);};
  const handler=control=>({enabled:()=>control.isEnabled(),moved:()=>dragged,moving:()=>vector.isMoving(),
    enable(){control.enable();return this;},disable(){control.disable();return this;}});
  for(const name of ['dragging','doubleClickZoom','touchZoom','scrollWheelZoom','boxZoom','keyboard','tapHold']){
    const current=map[name];if(!current)continue;
    handlers.set(name,{handler:current,enabled:current.enabled()});current.disable();
  }
  map.dragging=handler(vector.dragPan);
  map.doubleClickZoom=handler(vector.doubleClickZoom);
  map.touchZoom=handler(vector.touchZoomRotate);
  map.scrollWheelZoom=handler(vector.scrollZoom);
  map.keyboard=handler(vector.keyboard);
  function sync(){
    if(removed||syncing)return;
    syncing=true;
    try{
      original.setView.call(map,latLng(vector.getCenter()),vector.getZoom()+1,{animate:false,reset:true});
    }finally{syncing=false;}
  }
  map.latLngToLayerPoint=function(value){
    const p=vector.project(ll(value));return L.point(p.x,p.y).subtract(position());
  };
  map.layerPointToLatLng=function(value){
    const p=L.point(value).add(position());return latLng(vector.unproject([p.x,p.y]));
  };
  map.getBounds=function(){
    const size=map.getSize();
    return L.latLngBounds([[0,0],[size.x,0],[size.x,size.y],[0,size.y]].map(p=>latLng(vector.unproject(p))));
  };
  map.setView=function(center,zoom=vector.getZoom()+1,options){
    if(syncing)return original.setView.call(map,center,zoom,{...options,animate:false,reset:true});
    vector.jumpTo({center:ll(center),zoom:Math.max(map.getMinZoom(),Math.min(map.getMaxZoom(),zoom))-1});return map;
  };
  map.setZoom=function(zoom,options){vector.easeTo({zoom:zoom-1,duration:duration(options)});return map;};
  map.setZoomAround=function(anchor,zoom,options){
    const p=Array.isArray(anchor)||'lat' in anchor?ll(anchor):ll(map.containerPointToLatLng(anchor));
    vector.easeTo({zoom:zoom-1,around:p,duration:duration(options)});return map;
  };
  map.panTo=function(center,options){vector.easeTo({center:ll(center),duration:duration(options)});return map;};
  map.panBy=function(offset,options){const p=L.point(offset);vector.panBy([p.x,p.y],{duration:duration(options)});return map;};
  map.panInside=function(value,options={}){
    const p=vector.project(ll(value)),a=L.point(options.paddingTopLeft||options.padding||[0,0]),
      b=L.point(options.paddingBottomRight||options.padding||[0,0]),size=map.getSize();
    const x=p.x<a.x?p.x-a.x:p.x>size.x-b.x?p.x-(size.x-b.x):0;
    const y=p.y<a.y?p.y-a.y:p.y>size.y-b.y?p.y-(size.y-b.y):0;
    if(x||y)map.panBy([x,y],options);return map;
  };
  map.flyTo=function(center,zoom,options){vector.easeTo({center:ll(center),zoom:(zoom??map.getZoom())-1,duration:duration(options)});return map;};
  map.fitBounds=function(value,options={}){
    const bounds=L.latLngBounds(value);if(!bounds.isValid())return map;
    const a=L.point(options.paddingTopLeft||options.padding||[0,0]),b=L.point(options.paddingBottomRight||options.padding||[0,0]);
    vector.fitBounds([ll(bounds.getSouthWest()),ll(bounds.getNorthEast())],{
      padding:{top:a.y,left:a.x,right:b.x,bottom:b.y},retainPadding:false,
      maxZoom:(options.maxZoom??map.getMaxZoom())-1,bearing:vector.getBearing(),duration:duration(options)});return map;
  };
  map.flyToBounds=map.fitBounds;
  map.stop=function(){vector.stop();return map;};
  map.invalidateSize=function(options){
    original.invalidateSize.call(map,{...(typeof options==='object'?options:{}),pan:false});
    vector.resize();sync();return map;
  };
  map.getBearing=()=>vector.getBearing();
  map.setBearing=(bearing,options={})=>{vector.easeTo({bearing,duration:duration(options)});return map;};
  map.screenOffsetToWorld=offset=>L.point(rotateScreenOffset(offset,vector.getBearing()));
  function patchCircle(layer){
    if(!(layer instanceof L.Circle)||circles.has(layer))return;
    circles.set(layer,layer._project);
    layer._project=function(){
      this._point=map.latLngToLayerPoint(this._latlng);
      const metersPerPixel=2*Math.PI*L.CRS.Earth.R*Math.cos(this._latlng.lat*Math.PI/180)/(256*2**map.getZoom());
      this._radius=this._radiusY=this._mRadius/metersPerPixel;
      this._updateBounds();
    };
    layer.redraw();
  }
  const layerAdded=event=>patchCircle(event.layer);
  map.eachLayer(patchCircle);map.on('layeradd',layerAdded);
  function updateAttribution(){
    const sources=vector.getStyle()?.sources||{};
    const next=[...new Set(Object.keys(sources).map(id=>vector.getSource(id)?.attribution||sources[id].attribution).filter(Boolean))].join(' | ');
    if(next&&next!==attribution){
      if(attribution)map.attributionControl.removeAttribution(attribution);
      map.attributionControl.addAttribution(next);attribution=next;
    }
  }
  const resetDrag=()=>{dragged=false;};
  for(const type of ['pointerdown','keydown']){canvas.addEventListener(type,resetDrag,true);domEvents.push([type,resetDrag]);}
  on('move',sync);
  on('rotate',()=>{onBearing(vector.getBearing());map.fire('rotate',{bearing:vector.getBearing()});});
  on('dragstart',event=>{dragged=true;map.fire('dragstart',{originalEvent:event.originalEvent});});
  on('dragend',()=>map.fire('dragend'));
  on('rotatestart',()=>map.fire('rotatestart'));
  on('rotateend',()=>map.fire('rotateend'));
  on('zoomstart',event=>{if(event.originalEvent)map.fire('gesturestart');});
  on('resize',()=>{original.invalidateSize.call(map,{pan:false});sync();});
  on('idle',()=>{updateAttribution();onReady(raster?'raster':'vector');});
  on('error',onError);
  function cleanup(restore=true){
    if(removed)return;removed=true;
    map.off('unload',unload);map.off('layeradd',layerAdded);
    for(const [type,callback] of events)vector.off(type,callback);
    for(const [type,callback] of domEvents)canvas.removeEventListener(type,callback,true);
    if(restore)home.append(pane);
    for(const [name,method] of Object.entries(original))map[name]=method;
    for(const [name,current] of handlers){map[name]=current.handler;if(restore&&current.enabled)current.handler.enable();}
    for(const [circle,project] of circles)circle._project=project;
    delete map.getBearing;delete map.setBearing;delete map.screenOffsetToWorld;
    vector.remove();container.remove();
    if(restore)map.fire('viewreset');
  }
  function unload(){cleanup(false);}
  map.on('unload',unload);sync();onBearing(0);
  return {vector,cleanup,fallbackToRaster(){
    if(raster)return;raster=true;
    vector.setStyle({version:8,sources:{osm:{type:'raster',tiles:[location.origin+'/tiles/{z}/{x}/{y}.png'],tileSize:256,
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}},layers:[{id:'osm',type:'raster',source:'osm'}]});
  }};
}
