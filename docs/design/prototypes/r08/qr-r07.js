/* Fixed QR Model 2, version 2-L, byte mode, mask 0. Accepts only 32 ASCII hex characters. */
(function(root){
function matrix(token){
 if(!/^[a-f0-9]{32}$/.test(token))throw Error('Invalid QR payload');
 const bits=[];const put=(n,k)=>{for(let i=k-1;i>=0;i--)bits.push((n>>>i)&1)};
 put(4,4);put(32,8);for(const c of token)put(c.charCodeAt(0),8);put(0,4);
 const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>(a<<1)|b,0));
 function mul(a,b){let r=0;while(b){if(b&1)r^=a;b>>=1;a<<=1;if(a&256)a^=0x11d}return r}
 let gen=[1],alpha=1;for(let i=0;i<10;i++){const n=Array(gen.length+1).fill(0);gen.forEach((v,j)=>{n[j]^=v;n[j+1]^=mul(v,alpha)});gen=n;alpha=mul(alpha,2)}
 const rem=Array(10).fill(0);for(const b of data){const f=b^rem.shift();rem.push(0);for(let i=0;i<10;i++)rem[i]^=mul(gen[i+1],f)}
 const code=data.concat(rem),N=25, m=Array.from({length:N},()=>Array(N).fill(null));
 const set=(x,y,v)=>{if(x>=0&&y>=0&&x<N&&y<N)m[y][x]=+!!v};
 function finder(cx,cy){for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){const d=Math.max(Math.abs(x),Math.abs(y));set(cx+x,cy+y,d!==2&&d!==4)}}
 finder(3,3);finder(N-4,3);finder(3,N-4);
 for(let i=8;i<N-8;i++){set(i,6,i%2===0);set(6,i,i%2===0)}
 for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){const d=Math.max(Math.abs(x),Math.abs(y));set(18+x,18+y,d!==1)}
 const fb=0x77c4, f=i=>(fb>>i)&1;
 for(let i=0;i<=5;i++)set(8,i,f(i));set(8,7,f(6));set(8,8,f(7));set(7,8,f(8));for(let i=9;i<15;i++)set(14-i,8,f(i));
 for(let i=0;i<8;i++)set(N-1-i,8,f(i));for(let i=8;i<15;i++)set(8,N-15+i,f(i));set(8,N-8,1);
 let pos=0;for(let right=N-1;right>=1;right-=2){if(right===6)right=5;for(let j=0;j<N;j++){const y=((right+1)&2)===0?N-1-j:j;for(let c=0;c<2;c++){const x=right-c;if(m[y][x]!==null)continue;let b=pos<code.length*8?(code[pos>>3]>>(7-(pos&7)))&1:0;pos++;set(x,y,b^((x+y)%2===0))}}}
 return m
}
function svg(token){const m=matrix(token);let path='';for(let y=0;y<25;y++)for(let x=0;x<25;x++)if(m[y][x])path+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 33 33" role="img" aria-label="QR Code do convite" shape-rendering="crispEdges"><rect width="33" height="33" fill="white"/><path d="'+path+'" fill="#17131e"/></svg>'}
root.festiQR={matrix,svg};
})(globalThis);
