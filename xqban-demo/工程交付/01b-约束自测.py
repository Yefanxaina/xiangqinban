"""约束自测：验证 01-数据模型.sql 里的业务约束是否真的生效。
用法：python 01b-约束自测.py
"""
import sqlite3, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DDL = os.path.join(HERE, '01-数据模型.sql')

con = sqlite3.connect(':memory:')
con.executescript(open(DDL, encoding='utf-8').read())
c = con.cursor()
c.execute("insert into elder(id,name,id_card_hash,id_card_mask,village,group_name,created_at) "
          "values('E1','测试','h','m','三甲','二组',0)")
con.commit()

INSERT = ("insert into service_order(no,elder_id,item_code,item_name,line,source,platform_state,"
          "business_conclusion,result_source,evidence_verified,ledger_conclusion,created_at,updated_at) "
          "values (?,?,?,?,?,?,?,?,?,?,?,0,0)")

results = []

def case(label, args, expect):
    try:
        c.execute(INSERT, args)
        con.commit()
        got = 'ALLOWED'
    except sqlite3.IntegrityError:
        got = 'REJECTED'
    ok = got == expect
    results.append(ok)
    print(('  PASS  ' if ok else '  FAIL  ') + f'{label}: {got}（期望 {expect}）')

print('业务约束自测：')
case('mock + success + 已办结（禁止）',  ('T1','E1','X','测试','medical','voice','done','success','mock',1,'follow_up'), 'REJECTED')
case('mock + success + 待外部确认（允许存）', ('T1b','E1','X','测试','medical','voice','awaiting_external','success','mock',0,'follow_up'), 'ALLOWED')
case('manual + success + 已核验凭据',      ('T2','E1','X','测试','medical','voice','done','success','manual',1,'follow_up'), 'ALLOWED')
case('official + success',                 ('T3','E1','X','测试','medical','voice','done','success','official',1,'follow_up'), 'ALLOWED')
case('已办结但无证据',                     ('T4','E1','X','测试','medical','voice','done','unknown','mock',0,'follow_up'), 'REJECTED')
case('已办结但结论 unknown',               ('T5','E1','X','测试','medical','voice','done','unknown','official',1,'follow_up'), 'REJECTED')
case('closed 缺 scope/原因',               ('T6','E1','X','测试','medical','voice','done','na','manual',1,'closed'), 'REJECTED')

c.execute("insert into service_order(no,elder_id,item_code,item_name,line,source,platform_state,"
          "business_conclusion,result_source,evidence_verified,ledger_conclusion,closed_scope,close_reason_code,created_at,updated_at) "
          "values('T7','E1','X','测试','medical','voice','done','na','manual',1,'closed','this_round','EMPLOYEE_INSURED',0,0)")
con.commit()
print('  PASS  closed + this_round + 原因码：允许')

print()
print(f'结果：{sum(results)}/{len(results)} 通过')
sys.exit(0 if all(results) else 1)
