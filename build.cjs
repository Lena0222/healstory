const fs=require('fs');const path=require('path');const babel=require('@babel/core');
const root=__dirname;const modules=[];const ids=new Map();

// Load .env into process.env
const envFile=path.join(root,'.env');
if(fs.existsSync(envFile)){for(const line of fs.readFileSync(envFile,'utf8').split('\n')){const eq=line.indexOf('=');if(eq>0){const k=line.slice(0,eq).trim();const v=line.slice(eq+1).trim();if(k&&!k.startsWith('#'))process.env[k]=v;}}}

function bundle(filename){
 filename=fs.realpathSync(filename);if(ids.has(filename))return ids.get(filename);
 const id=modules.length;ids.set(filename,id);modules.push('');
 let source=fs.readFileSync(filename,'utf8');
 if(filename.startsWith(path.join(root,'src'))){source=babel.transformSync(source,{filename,babelrc:false,configFile:false,plugins:[['@babel/plugin-transform-typescript',{isTSX:true,allowDeclareFields:true}],['@babel/plugin-transform-react-jsx',{runtime:'automatic'}],'@babel/plugin-transform-modules-commonjs']}).code;}
 source=source.replaceAll('process.env.NODE_ENV','"production"');
 source=source.replace(/process\.env\.([A-Z_]+)/g,(_,k)=>JSON.stringify(process.env[k]??''));
 source=source.replace(/require\(['"]([^'"]+)['"]\)/g,(_,name)=>{let resolved;if(name.startsWith('.')){const base=path.resolve(path.dirname(filename),name);resolved=['','.tsx','.ts','.js','/index.tsx','/index.ts','/index.js'].map(ext=>base+ext).find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());}else resolved=require.resolve(name,{paths:[path.dirname(filename),root]});if(!resolved)throw Error('Cannot resolve '+name);return `require(${bundle(resolved)})`;});
 modules[id]=`function(module,exports,require){\n${source}\n}`;return id;
}
const entry=bundle(path.join(root,'src/browser.tsx'));fs.mkdirSync(path.join(root,'dist'),{recursive:true});fs.writeFileSync(path.join(root,'dist/app.js'),`(()=>{const modules=[${modules.join(',\n')}];const cache={};function require(id){if(cache[id])return cache[id].exports;const module={exports:{}};cache[id]=module;modules[id](module,module.exports,require);return module.exports;}require(${entry});})();`);
fs.copyFileSync(path.join(root,'src/styles.css'),path.join(root,'dist/styles.css'));fs.mkdirSync(path.join(root,'dist/app'),{recursive:true});fs.copyFileSync(path.join(root,'src/app/globals.css'),path.join(root,'dist/app/globals.css'));fs.copyFileSync(path.join(root,'index.html'),path.join(root,'dist/index.html'));
// PWA manifest (iPhone Safari 홈 화면 추가용) — dist/manifest.webmanifest 로 배포
const manifestSrc=path.join(root,'manifest.webmanifest');if(fs.existsSync(manifestSrc))fs.copyFileSync(manifestSrc,path.join(root,'dist/manifest.webmanifest'));
// Copy static assets
const srcAssets=path.join(root,'src/assets');if(fs.existsSync(srcAssets)){const copyDir=(src,dest)=>{fs.mkdirSync(dest,{recursive:true});for(const f of fs.readdirSync(src)){const s=path.join(src,f),d=path.join(dest,f);fs.statSync(s).isDirectory()?copyDir(s,d):fs.copyFileSync(s,d);}};copyDir(srcAssets,path.join(root,'dist/assets'));}
// 독립 랜딩페이지: dist/landing.html + dist/landing/* 로 출력한다(루트 '/\' 앱 index.html은 그대로).
const srcLanding=path.join(root,'landing');
if(fs.existsSync(srcLanding)){
 const landingDest=path.join(root,'dist/landing');fs.mkdirSync(landingDest,{recursive:true});
 for(const f of fs.readdirSync(srcLanding)){const s=path.join(srcLanding,f);if(fs.statSync(s).isFile())fs.copyFileSync(s,path.join(landingDest,f));}
 const landingIndex=path.join(srcLanding,'index.html');
 if(fs.existsSync(landingIndex))fs.copyFileSync(landingIndex,path.join(root,'dist/landing.html'));
 console.log('Copied landing page -> dist/landing.html + dist/landing/*');
}
// 공개 개인정보처리방침 페이지: 루트 privacy.html → dist/privacy.html (Vercel·로컬 모두 /privacy.html로 서빙)
const privacySrc=path.join(root,'privacy.html');
if(fs.existsSync(privacySrc)){fs.copyFileSync(privacySrc,path.join(root,'dist/privacy.html'));console.log('Copied privacy page -> dist/privacy.html');}
console.log('Built local browser preview');
