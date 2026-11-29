"""Proposed synthetic drift fixture entry run(cid), separate fresh cluster only."""
def run(cid,h):
    tables=("farmers","harvest_logs","scan_sessions","farm_plots")
    for name in tables:
        h.need(h.scalar(cid,f"to_regclass('public.{name}') IS NULL")=="t","fixture needs pristine namespace")
    sql="""
BEGIN;
CREATE TABLE public.farmers(id uuid PRIMARY KEY,payout_upi_id text,kyc_status text);
CREATE TABLE public.scan_sessions(id uuid PRIMARY KEY,farmer_id text NOT NULL);
CREATE TABLE public.harvest_logs(id uuid PRIMARY KEY);
CREATE TABLE public.farm_plots(id uuid PRIMARY KEY,farmer_id uuid NOT NULL,nickname text NOT NULL);
INSERT INTO public.farmers VALUES ('00000000-0000-4000-a000-000000000101',NULL,'fixture');
INSERT INTO public.scan_sessions VALUES ('00000000-0000-4000-a000-000000000301','00000000-0000-4000-a000-000000000101');
INSERT INTO public.harvest_logs VALUES ('00000000-0000-4000-a000-000000000401');
INSERT INTO public.farm_plots VALUES ('00000000-0000-4000-a000-000000000501','00000000-0000-4000-a000-000000000101','fixture');
COMMIT;
"""
    h.query(cid,sql)
    h.need(h.scalar(cid,"session_user||'/'||current_user||'/'||current_database()")=="postgres/postgres/postgres","drift identity")
    def poststate():
        return [h.scalar(cid,q) for q in (
            "count(*) FROM public.farmers WHERE payout_upi_id IS NULL AND kyc_status='fixture'",
            "count(*) FROM public.scan_sessions s JOIN public.farmers f ON s.farmer_id=f.id::text",
            "count(*) FROM public.harvest_logs",
            "count(*) FROM public.farm_plots p JOIN public.farmers f ON p.farmer_id=f.id WHERE p.nickname='fixture'")]
    h.need(poststate()==["1"]*4,"positive shape/count controls")
    for stmt,state in [
        ("SELECT farm_name FROM public.farmers","42703"),
        ("SELECT payout_upi FROM public.farmers","42703"),
        ("SELECT payout_kyc_status FROM public.farmers","42703"),
        ("SELECT farmer_id FROM public.harvest_logs","42703"),
        ("SELECT plot_name FROM public.farm_plots","42703"),
        ("SELECT count(*) FROM public.scan_sessions s JOIN public.farmers f ON s.farmer_id=f.id","42883")]:
        p=h.session(cid,"postgres",stmt+";")
        h.need(p.returncode==3 and h.states(p)==[state.encode()],"drift SQLSTATE "+state)
    h.need(poststate()==["1"]*4,"independent committed poststate")
