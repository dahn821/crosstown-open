// Insets are measured against the actual map viewport, including browser
// resizing and sheet transitions. Keep a usable center even on small screens.
export function mapFramePadding({width,height,top=0,bottom=0,left=0,right=0,margin=24}){
  function pair(a,b,size){
    a=Math.max(0,a)+margin;b=Math.max(0,b)+margin;
    const available=Math.max(0,size-96),sum=a+b;
    if(sum>available&&sum){const scale=available/sum;a*=scale;b*=scale;}
    return [Math.round(a),Math.round(b)];
  }
  const [l,r]=pair(left,right,width),[t,b]=pair(top,bottom,height);
  return {paddingTopLeft:[l,t],paddingBottomRight:[r,b]};
}
