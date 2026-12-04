import test from 'node:test';
import assert from 'node:assert/strict';
import { allowsLocalGuestGeneration } from './localGuestGeneration';

test('guest generation only permits local development and same-origin requests',()=>{
 const local={production:false,remoteAddress:'127.0.0.1',host:'localhost:3000',origin:'http://localhost:3000',fetchSite:'same-origin'};
 assert.equal(allowsLocalGuestGeneration(local),true);
 assert.equal(allowsLocalGuestGeneration({...local,production:true}),false);
 assert.equal(allowsLocalGuestGeneration({...local,flag:'0'}),false);
 assert.equal(allowsLocalGuestGeneration({...local,remoteAddress:'192.168.1.12'}),false);
 assert.equal(allowsLocalGuestGeneration({...local,host:'example.com:3000'}),false);
 assert.equal(allowsLocalGuestGeneration({...local,origin:'https://example.com'}),false);
 assert.equal(allowsLocalGuestGeneration({...local,fetchSite:'cross-site'}),false);
 assert.equal(allowsLocalGuestGeneration({...local,forwarded:true}),false);
 assert.equal(allowsLocalGuestGeneration({...local,remoteAddress:'::ffff:127.0.0.1',host:'127.0.0.1:3000',origin:undefined}),true);
 assert.equal(allowsLocalGuestGeneration({...local,port:8080,host:'localhost:8080',origin:'http://localhost:8080'}),true);
 assert.equal(allowsLocalGuestGeneration({...local,port:8080,host:'localhost:3000',origin:'http://localhost:3000'}),false);
});
