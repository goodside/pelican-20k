// Timeline in seconds. The LCD contains two intentionally low-resolution
// modes and the final act includes three very different rendering workloads.
export const cuts=[0,7.5,15,22.5,33.75,41.25,48.75,53.90625,61.875,78.75,82.5]
export const times=[2,8,12,16,20,23,26.5,29,31.5,33,35,39,42,45,47,49,51,53,55,57,59,60.4,61,64,67,70,73,76,78,79.7,81.5]
const rounded=n=>+n.toFixed(2)

export function measure(frames,duration=82.5,ranges=cuts){
  // Each row contains audio time, wall-clock completion time, height, samples and scene.
  // The final row is the first draw of the next loop. Include the gap at the seam.
  const end=frames.length-1
  const gaps=frames.slice(1).map((a,k)=>a[1]-frames[k][1]).sort((a,b)=>a-b)
  const sections=ranges.slice(0,-1).map((t,j)=>{
    const rows=frames.slice(0,end).filter(a=>a[0]>=t&&a[0]<ranges[j+1])
    const heights=rows.map(a=>a[2])
    return {t,fps:rounded(rows.length/(ranges[j+1]-t)),height:[Math.min(...heights),Math.max(...heights)]}
  })
  // The number of completions in a sliding second can only decrease just
  // after a completion leaves it. Check (t, t + 1000 ms] at each such event.
  let worst=Infinity,at=0,j=0
  for(let i=0;i<end&&frames[i][1]+1000<=frames[end][1];i++){
    while(j<=end&&frames[j][1]<=frames[i][1]+1000)j++
    if(j-i-1<worst){worst=j-i-1;at=frames[i][0]}
  }
  return {frames:end,fps:rounded(end/duration),wallFps:rounded(1000*end/(frames[end][1]-frames[0][1])),
    worstSecond:worst,at:rounded(at),p99ms:rounded(gaps[Math.floor(.99*end)]),maxMs:rounded(gaps.at(-1)),
    wrap:[frames[end-1][0],frames[end][0]],sections}
}
