"""Proposed fixture entry run(cid), only following C2 GO and fresh Replay 3."""
def run(cid, h):
    # h is the reviewed host module. Every session call opens a NEW TCP login.
    uid=lambda suffix: "00000000-0000-4000-a000-"+str(suffix).zfill(12)
    pairs=[("farmers","name",101,102),("customers","full_name",201,202)]
    roles={"r465_a":"authenticated","r465_b":"authenticated","r465_anon":"anon","r465_svc":"service_role"}
    setup=["BEGIN;",r"\getenv pw POSTGRES_PASSWORD"]
    for login,role in roles.items():
        setup.extend([f"CREATE ROLE {login} LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD :'pw';",
                      f"GRANT {role} TO {login};"])
    for table,col,a,b in pairs:
        for n in (a,b):
            user=uid(n)
            row=uid(n+1000)
            phone="r465-"+str(n)
            setup.append(f"INSERT INTO auth.users(id,raw_app_meta_data,raw_user_meta_data) VALUES ('{user}','{{}}','{{}}');")
            pc="phone" if table=="farmers" else "phone_number"
            setup.append(f"INSERT INTO public.{table}(id,user_id,{col},{pc}) VALUES ('{row}','{user}','r465-{n}','{phone}');")
    h.query(cid,"\n".join(setup+["COMMIT;"]))
    def call(login, identity, statement, expect, deny=False):
        role=roles[login]
        set_claim=f"SET LOCAL request.jwt.claim.sub='{identity}';" if identity else ""
        who=f"SELECT session_user,current_user,coalesce(auth.uid()::text,'none');"
        script=f"BEGIN; SET LOCAL ROLE {role}; {set_claim} {who} {statement}; COMMIT;"
        p=h.session(cid,login,script)
        lines=p.stdout.decode().splitlines()
        h.need(lines and lines[0]==login+"|"+role+"|"+(identity or "none"),"fixture caller")
        if deny and p.returncode==3 and h.states(p)==[b"42501"]:
            print("role/SQLSTATE",login,role,"42501")
            return
        h.need(p.returncode==0 and not h.states(p) and lines[1:]==[expect],"fixture expected "+expect)
    for table,col,a,b in pairs:
        def snapshot():
            return h.query(cid,f"SELECT id,user_id,{col} FROM public.{table} WHERE id IN ('{uid(a+1000)}','{uid(b+1000)}') ORDER BY id;")
        original=snapshot()
        h.need(original.splitlines()==[f"{uid(n+1000)}|{uid(n)}|r465-{n}" for n in (a,b)],"owner control")
        h.need(h.scalar(cid,"count(*) FROM pg_roles WHERE rolname IN ('r465_a','r465_b','r465_anon','r465_svc') AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit")=="4","genuine callers")
        h.need(h.scalar(cid,f"pg_get_userbyid(relowner) NOT IN ('anon','authenticated','service_role','r465_a','r465_b','r465_anon','r465_svc') AND relrowsecurity FROM pg_class WHERE oid='public.{table}'::regclass")=="t","owner exclusion/RLS")
        h.need(h.scalar(cid,"count(*) FROM pg_roles WHERE (rolname IN ('authenticated','anon') AND NOT rolbypassrls AND NOT rolsuper) OR (rolname='service_role' AND rolbypassrls AND NOT rolsuper)")=="3","effective role flags")
        def read(n):
            return f"SELECT count(*) FROM public.{table} WHERE id='{uid(n+1000)}'"
        def write(n):
            return f"WITH w AS (UPDATE public.{table} SET {col}='fixture-mutation' WHERE id='{uid(n+1000)}' RETURNING id) SELECT count(*) FROM w"
        for login,own,other in (("r465_a",a,b),("r465_b",b,a)):
            call(login,uid(own),read(own),"1")
            call(login,uid(own),read(other),"0")
            call(login,uid(own),write(other),"0",deny=True)
            h.need(snapshot()==original,"committed cross-tenant poststate")
        call("r465_anon",None,read(a),"0",deny=True)
        call("r465_anon",None,write(a),"0",deny=True)
        call("r465_svc",None,f"SELECT count(*) FROM public.{table} WHERE id IN ('{uid(a+1000)}','{uid(b+1000)}')","2")
        h.need(snapshot()==original,"independent final committed state")
