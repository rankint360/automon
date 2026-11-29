import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
export function openDatabase(filename=':memory:'){
  const sqlite=new DatabaseSync(filename);sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
  // Local migration runner only; schema changes never occur in Worker requests.
  sqlite.exec('CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)');
  const dir=new URL('../drizzle/',import.meta.url);
  for(const file of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()){
    if(sqlite.prepare('SELECT name FROM local_migrations WHERE name=?').get(file))continue;
    sqlite.exec('BEGIN');try{sqlite.exec(readFileSync(new URL(file,dir),'utf8'));sqlite.prepare('INSERT INTO local_migrations VALUES(?)').run(file);sqlite.exec('COMMIT');}catch(e){sqlite.exec('ROLLBACK');throw e;}
  }
  class Statement{
    constructor(sql,params=[]){this.sql=sql;this.params=params;}
    bind(...params){return new Statement(this.sql,params);}
    async first(){return sqlite.prepare(this.sql).get(...this.params)||null;}
    async all(){return {results:sqlite.prepare(this.sql).all(...this.params)};}
    async run(){const r=sqlite.prepare(this.sql).run(...this.params);return {success:true,meta:{changes:Number(r.changes)}};}
  }
  return {prepare:sql=>new Statement(sql),async batch(statements){sqlite.exec('BEGIN');try{const out=[];for(const s of statements){const stmt=sqlite.prepare(s.sql);if(/^\s*SELECT/i.test(s.sql))out.push({results:stmt.all(...s.params),success:true,meta:{changes:0}});else{const r=stmt.run(...s.params);out.push({success:true,meta:{changes:Number(r.changes)}});}}sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}},close:()=>sqlite.close()};
}
