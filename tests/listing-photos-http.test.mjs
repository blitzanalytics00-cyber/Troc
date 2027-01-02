import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHandler } from '../src/http/app.js';
import { createMemoryRepository } from '../src/repositories/memory-repository.js';
import { createPrivatePhotoStorage } from '../src/services/private-photo-storage.js';

const png = Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]);
function request(handler, { method='GET', url='/', token, bytes, contentType }={}) {
  const req=new EventEmitter(); req.method=method; req.url=url; req.headers={}; req.setEncoding=()=>{};
  if(token) req.headers.authorization=`Bearer ${token}`;
  if(contentType) req.headers['content-type']=contentType;
  if(bytes) req.headers['content-length']=String(bytes.length);
  const res={headers:{},writeHead(status,headers={}){this.status=status;Object.assign(this.headers,headers);},end(body){this.body=body;}};
  const pending=handler(req,res);
  setImmediate(()=>{if(bytes) req.emit('data',bytes);req.emit('end');});
  return pending.then(()=>({status:res.status,headers:res.headers,body:typeof res.body==='string' && res.body ? JSON.parse(res.body) : res.body}));
}
async function setup(ownerStatus='ACTIVE'){
  const root=await mkdtemp(join(tmpdir(),'troc-photo-http-'));
  const listing={id:'lst_public',ownerUserId:'owner',listingType:'GOODS',title:'Vélo',description:'Un vélo en bon état.',category:'Sport',city:'Casablanca',status:'PUBLISHED'};
  const repository=createMemoryRepository({listings:[listing],users:[{id:'owner',accountStatus:ownerStatus,role:'MEMBER'}]});
  const authService={authenticate:async token=>token==='owner-token'?{id:'owner'}:token==='other-token'?{id:'other'}:null};
  const storage=createPrivatePhotoStorage({rootDirectory:root});
  return {root,repository,storage,handler:createHandler({repository,authService,photoStorage:storage})};
}

test('owner can upload a photo but metadata remains pending and is not publicly served',async()=>{
  const x=await setup();
  try {
    const uploaded=await request(x.handler,{method:'POST',url:'/api/v1/listings/lst_public/photos',token:'owner-token',bytes:png,contentType:'image/png'});
    assert.equal(uploaded.status,201,JSON.stringify(uploaded)); assert.equal(uploaded.body.photo.moderationStatus,'PENDING');
    assert.equal('storageKey' in uploaded.body.photo,false);
    const publicRead=await request(x.handler,{url:`/api/v1/listing-photos/${uploaded.body.photo.id}`});
    assert.equal(publicRead.status,404);
  } finally { await rm(x.root,{recursive:true,force:true}); }
});

test('another member cannot upload to or delete photos from someone else listing',async()=>{
  const x=await setup();
  try {
    assert.equal((await request(x.handler,{method:'POST',url:'/api/v1/listings/lst_public/photos',token:'other-token',bytes:png,contentType:'image/png'})).status,404);
    assert.equal((await request(x.handler,{method:'DELETE',url:'/api/v1/listings/lst_public/photos/pho_1',token:'other-token'})).status,404);
  } finally { await rm(x.root,{recursive:true,force:true}); }
});

test('photo upload requires authentication and valid image signature',async()=>{
  const x=await setup();
  try {
    assert.equal((await request(x.handler,{method:'POST',url:'/api/v1/listings/lst_public/photos',bytes:png,contentType:'image/png'})).status,401);
    assert.equal((await request(x.handler,{method:'POST',url:'/api/v1/listings/lst_public/photos',token:'owner-token',bytes:Buffer.from('not png'),contentType:'image/png'})).status,400);
  } finally { await rm(x.root,{recursive:true,force:true}); }
});

test('owner can remove an uploaded photo',async()=>{
  const x=await setup();
  try {
    const uploaded=await request(x.handler,{method:'POST',url:'/api/v1/listings/lst_public/photos',token:'owner-token',bytes:png,contentType:'image/png'});
    const deleted=await request(x.handler,{method:'DELETE',url:`/api/v1/listings/lst_public/photos/${uploaded.body.photo.id}`,token:'owner-token'});
    assert.equal(deleted.status,204);
  } finally { await rm(x.root,{recursive:true,force:true}); }
});

test('public gallery lists only approved photos for a published listing', async () => {
  const x = await setup();
  try {
    const pending = await request(x.handler, { method:'POST', url:'/api/v1/listings/lst_public/photos', token:'owner-token', bytes:png, contentType:'image/png' });
    assert.equal(pending.status, 201);
    const hidden = await request(x.handler, { url:'/api/v1/listings/lst_public/photos/public' });
    assert.equal(hidden.status, 200);
    assert.deepEqual(hidden.body.photos, []);
    const approved = await x.repository.moderateListingPhoto({ photoId:pending.body.photo.id, moderatorUserId:'moderator', decision:'APPROVED' });
    assert.equal(approved.moderationStatus, 'APPROVED');
    const visible = await request(x.handler, { url:'/api/v1/listings/lst_public/photos/public' });
    assert.equal(visible.status, 200);
    assert.deepEqual(visible.body.photos.map(p => p.id), [pending.body.photo.id]);
    assert.equal('storageKey' in visible.body.photos[0], false);
  } finally { await rm(x.root, { recursive:true, force:true }); }
});

test('public gallery does not expose photos for an unpublished listing', async () => {
  const x = await setup();
  try {
    const listing = await x.repository.getListing('lst_public');
    await x.repository.updateListingStatus('lst_public', 'owner', 'ARCHIVED');
    const hidden = await request(x.handler, { url:'/api/v1/listings/lst_public/photos/public' });
    assert.equal(hidden.status, 200);
    assert.deepEqual(hidden.body.photos, []);
  } finally { await rm(x.root, { recursive:true, force:true }); }
});

test('public gallery hides photos when the listing owner account is suspended', async () => {
  const x = await setup('SUSPENDED');
  try {
    const visible = await request(x.handler, { url:'/api/v1/listings/lst_public/photos/public' });
    assert.equal(visible.status, 200);
    assert.deepEqual(visible.body.photos, []);
  } finally { await rm(x.root, { recursive:true, force:true }); }
});
