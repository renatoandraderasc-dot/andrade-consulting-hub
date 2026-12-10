WITH g AS (
  SELECT store_id,department,sum(coalesce(meta_vendas,0)) tv,sum(coalesce(meta_volume,0)) tq,
         sum(coalesce(meta_mix,0)) tm,sum(coalesce(meta_lucro,0)) tl
  FROM public.store_daily_metrics WHERE date BETWEEN '2026-12-01' AND '2026-12-31'
  GROUP BY store_id,department HAVING sum(coalesce(meta_vendas,0))>0
), h AS (
  SELECT m.store_id,m.department,m.date,
    floor((extract(day from m.date)-1+extract(dow from date_trunc('month',m.date)))/7)::int+1 semana,
    extract(dow from m.date)::int dow,
    nullif(m.realizado_vendas,0) v,nullif(m.realizado_volume,0) q,nullif(m.realizado_mix,0) x,nullif(m.realizado_lucro,0) l
  FROM public.store_daily_metrics m JOIN g USING(store_id,department)
  WHERE (m.date BETWEEN '2026-11-01' AND '2026-11-30' OR m.date BETWEEN '2025-12-01' AND '2025-12-31')
    AND NOT public.meta_dia_sazonal(m.date)
), slots AS (
  SELECT store_id,department,semana,dow,avg(v) v,avg(q) q,avg(x) x,sum(l)/nullif(sum(v),0)*100 marg
  FROM h GROUP BY store_id,department,semana,dow
), dias AS (
  SELECT store_id,department,dow,avg(v) v,avg(q) q,avg(x) x,sum(l)/nullif(sum(v),0)*100 marg
  FROM h GROUP BY store_id,department,dow
), normal_aa AS (
  SELECT store_id,department,avg(v) v,avg(q) q,avg(x) x FROM h WHERE date BETWEEN '2025-12-01' AND '2025-12-31'
  GROUP BY store_id,department
), alvo AS (
  SELECT m.id,m.store_id,m.department,m.date,m.dia_ativo,g.tv,g.tq,g.tm,g.tl,
    public.meta_dia_sazonal(m.date) saz,
    coalesce(s.v,d.v,1) v,coalesce(s.q,d.q,s.v,d.v,1) q,coalesce(s.x,d.x,s.v,d.v,1) x,
    coalesce(s.marg,d.marg,g.tl/nullif(g.tv,0)*100,0) marg,
    y.realizado_vendas yv,y.realizado_volume yq,y.realizado_mix yx,y.realizado_lucro yl,
    n.v nv,n.q nq,n.x nx
  FROM public.store_daily_metrics m JOIN g USING(store_id,department)
  LEFT JOIN slots s ON s.store_id=m.store_id AND s.department=m.department
    AND s.dow=extract(dow from m.date)::int
    AND s.semana=floor((extract(day from m.date)-1+extract(dow from date_trunc('month',m.date)))/7)::int+1
  LEFT JOIN dias d ON d.store_id=m.store_id AND d.department=m.department AND d.dow=extract(dow from m.date)::int
  LEFT JOIN normal_aa n ON n.store_id=m.store_id AND n.department=m.department
  LEFT JOIN public.store_daily_metrics y ON y.store_id=m.store_id AND y.department=m.department AND y.date=(m.date-interval '1 year')::date
  WHERE m.date BETWEEN '2026-12-01' AND '2026-12-31'
), medias AS (
  SELECT store_id,department,avg(v) av,avg(q) aq,avg(x) ax FROM alvo WHERE NOT saz GROUP BY store_id,department
), w0 AS (
  SELECT a.*,b.av,b.aq,b.ax,
    greatest(0,CASE WHEN saz THEN CASE WHEN yv=0 THEN 0 WHEN yv IS NOT NULL AND nv>0 THEN yv*av/nv ELSE av END ELSE v END) wv
  FROM alvo a JOIN medias b USING(store_id,department)
), w AS (
  SELECT w0.*,
    greatest(0,CASE WHEN saz AND yv=0 THEN 0 WHEN saz AND yq IS NOT NULL AND nq>0 AND aq>0 THEN yq*aq/nq ELSE q*wv/nullif(v,0) END) wq,
    greatest(0,CASE WHEN saz AND yv=0 THEN 0 WHEN saz AND yx IS NOT NULL AND nx>0 AND ax>0 THEN yx*ax/nx ELSE x*wv/nullif(v,0) END) wx,
    wv*greatest(0,CASE WHEN saz AND yv>0 AND yl IS NOT NULL THEN yl/yv*100 ELSE marg END) wl
  FROM w0
), somas AS (
  SELECT *,sum(wv) over p sv,sum(wq) over p sq,sum(wx) over p sx,sum(wl) over p sl,
    sum(wv) filter(where dia_ativo) over p avs,sum(wq) filter(where dia_ativo) over p aqs,
    sum(wx) filter(where dia_ativo) over p axs,sum(wl) filter(where dia_ativo) over p als,
    max(date) filter(where wv>0) over p ultimo_base,
    max(date) filter(where dia_ativo AND wv>0) over p ultimo_ativo
  FROM w WINDOW p AS (PARTITION BY store_id,department)
), arred AS (
 SELECT *,
  round(tv*wv/nullif(sv,0),2) bv,round(tq*wq/nullif(sq,0),3) bq,round(tm*wx/nullif(sx,0),0) bx,
  round(tl*coalesce(wl/nullif(sl,0),wv/nullif(sv,0)),2) bl,
  CASE WHEN dia_ativo THEN round(tv*wv/nullif(avs,0),2) ELSE 0 END mv,
  CASE WHEN dia_ativo THEN round(tq*wq/nullif(aqs,0),3) ELSE 0 END mq,
  CASE WHEN dia_ativo THEN round(tm*wx/nullif(axs,0),0) ELSE 0 END mx,
  CASE WHEN dia_ativo THEN round(tl*coalesce(wl/nullif(als,0),wv/nullif(avs,0)),2) ELSE 0 END ml
 FROM somas WHERE avs>0
), finais AS (
 SELECT *,
  coalesce(bv,0)+CASE WHEN date=ultimo_base THEN tv-sum(coalesce(bv,0)) over p ELSE 0 END base_v,
  coalesce(bq,0)+CASE WHEN date=ultimo_base THEN tq-sum(coalesce(bq,0)) over p ELSE 0 END base_q,
  coalesce(bx,0)+CASE WHEN date=ultimo_base THEN tm-sum(coalesce(bx,0)) over p ELSE 0 END base_x,
  coalesce(bl,0)+CASE WHEN date=ultimo_base THEN tl-sum(coalesce(bl,0)) over p ELSE 0 END base_l,
  coalesce(mv,0)+CASE WHEN date=ultimo_ativo THEN tv-sum(coalesce(mv,0)) over p ELSE 0 END nova_v,
  coalesce(mq,0)+CASE WHEN date=ultimo_ativo THEN tq-sum(coalesce(mq,0)) over p ELSE 0 END nova_q,
  coalesce(mx,0)+CASE WHEN date=ultimo_ativo THEN tm-sum(coalesce(mx,0)) over p ELSE 0 END nova_x,
  coalesce(ml,0)+CASE WHEN date=ultimo_ativo THEN tl-sum(coalesce(ml,0)) over p ELSE 0 END nova_l
 FROM arred WINDOW p AS (PARTITION BY store_id,department)
), gravado AS (
 UPDATE public.store_daily_metrics m SET meta_vendas=f.nova_v,meta_volume=f.nova_q,meta_mix=f.nova_x,meta_lucro=f.nova_l,
  meta_margem_pct=CASE WHEN f.nova_v>0 THEN round(f.nova_l/f.nova_v*100,4) ELSE 0 END,
  meta_base_vendas=f.base_v,meta_base_volume=f.base_q,meta_base_mix=f.base_x,
  meta_base_margem_pct=CASE WHEN f.base_v>0 THEN round(f.base_l/f.base_v*100,4) ELSE 0 END
 FROM finais f WHERE m.id=f.id
 RETURNING m.store_id,m.department,m.date,m.dia_ativo,m.meta_vendas,m.meta_volume,m.meta_mix,m.meta_lucro
)
SELECT r.store_id,r.department,count(*) dias,
 sum(r.meta_vendas)=g.tv venda_preservada,sum(r.meta_volume)=g.tq volume_preservado,
 sum(r.meta_mix)=g.tm mix_preservado,sum(r.meta_lucro)=g.tl lucro_preservado,
 count(*) filter(where NOT r.dia_ativo AND (r.meta_vendas<>0 OR r.meta_lucro<>0)) fechados_com_meta
FROM gravado r JOIN g USING(store_id,department)
GROUP BY r.store_id,r.department,g.tv,g.tq,g.tm,g.tl;
