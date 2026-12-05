import {assetCatalog,assetGap,presentationKey,verifyPngHeader,type AssetRecord} from '../contracts/assets';
import {sha256} from '../contracts/content';

const files=typeof window==='undefined' ? {} :
  import.meta.glob<string>('./assets/adventure/*.png',{query:'?url',import:'default',eager:true});

export function sharedKey(id:string, region?:{presentationTextures?:Readonly<Record<string,string>>}) {
  const pinned=region?.presentationTextures?.[id];
  if(pinned) return pinned;
  const record=assetCatalog.get(id);
  if(!record) assetGap(id,'未登记的共享资源');
  return presentationKey(record);
}

export async function decodeSharedImage(asset:AssetRecord) {
  const url=files['./assets/adventure/'+asset.file];
  if(!url) assetGap(asset.id,'客户端缺少共享图片');
  try {
    const response=await fetch(url,{signal:AbortSignal.timeout(10000)});
    if(!response.ok) assetGap(asset.id,'图片读取失败（'+response.status+'）');
    const bytes=new Uint8Array(await response.arrayBuffer());
    verifyPngHeader(asset,bytes);
    if(await sha256(bytes)!==asset.contentHash) assetGap(asset.id,'图片校验失败');
    const image=new Image();
    const blobUrl=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
    try {
      image.src=blobUrl;
      await image.decode();
      if(image.naturalWidth!==asset.width || image.naturalHeight!==asset.height)
        assetGap(asset.id,'解码尺寸不符');
      return image;
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  } catch(error) {
    if(error instanceof Error && error.message.startsWith('asset_gap ')) throw error;
    assetGap(asset.id,'图片加载或解码失败');
  }
}
