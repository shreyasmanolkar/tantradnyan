-- Run after schema.sql. All fixtures roll back.
begin;
do $$
declare
  tenant uuid := gen_random_uuid();
  root_id uuid := gen_random_uuid();
  u uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  p uuid := gen_random_uuid();
  a text := '111111111111';
  b text := '222222222222';
begin
  insert into organizations(org,name) values(tenant,'disposable');
  insert into organizational_units values(tenant,root_id,null,'root');
  insert into accounts(org,account,ou,state) values(tenant,a,root_id,'active'),(tenant,b,root_id,'active');
  insert into principals(account,pid,kind,name) values(a,u,'user','Ada'),(b,g,'group','review');
  insert into users(account,pid) values(a,u);
  insert into groups(account,pid) values(b,g);
  begin
    insert into group_memberships values(b,g,u);
    raise exception 'cross-account membership succeeded';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into users(account,pid) values(b,g);
    raise exception 'group became user';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into principals(account,pid,kind,name) values(a,gen_random_uuid(),'user','ada');
    raise exception 'duplicate live user';
  exception when unique_violation then null;
  end;
  insert into policies(account,policy,name,kind,active) values(a,p,'reader','identity',1);
  insert into policy_versions values(a,p,1,'{}','{}','fixture');
  set constraints all immediate;
  begin
    update policies set active=2 where policy=p;
    raise exception 'dangling revision';
  exception when foreign_key_violation then null;
  end;
  update principals set deleted_at=now() where pid=u;
  insert into principals(account,pid,kind,name) values(a,gen_random_uuid(),'user','Ada');
end $$;
rollback;
