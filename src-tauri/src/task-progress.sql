WITH RECURSIVE
scope AS MATERIALIZED (
  SELECT id,prior,day,deadline,project,label,local_day
  FROM task_dates LEFT JOIN completions ON task=id
  WHERE day BETWEEN ?1 AND ?2 AND (?4='' OR project=?4) AND (?5=0 OR label=?5)
),
chain(root,id) AS (
  SELECT t.id,t.id FROM scope t LEFT JOIN scope parent ON t.prior=parent.id WHERE parent.id IS NULL
  UNION ALL
  SELECT chain.root,child.id FROM chain JOIN scope child ON child.prior=chain.id
),
outcome AS (
  SELECT root, min(local_day) completed FROM chain JOIN scope USING(id) GROUP BY root
)
SELECT json_object('day',day,'project',project,'label',label,'total',count(*),
  'done',count(completed),'late',sum(CASE WHEN completed>deadline THEN 1 ELSE 0 END),
  'missed',sum(CASE WHEN completed IS NULL AND deadline<?3 THEN 1 ELSE 0 END))
FROM outcome JOIN scope ON id=root
GROUP BY day,project,label ORDER BY day
