"""Merged defense flow through real SQLite, HTTP, worker and SSE boundaries."""
from io import BytesIO
import time
import uuid
import zipfile
import pytest
from docx import Document
from tests.conftest import account, events, send, session
from app.parsers.defense_material import extract_text

def material(client,auth,confirmed=True):
    document=Document()
    document.add_paragraph('校园能耗预测研究')
    document.add_paragraph('使用历史数据建立预测模型，实验误差下降12%，仍需扩大样本验证。')
    output=BytesIO(); document.save(output)
    response=client.post('/api/v1/defense-materials',headers={**auth,'Idempotency-Key':uuid.uuid4().hex},
        files={'file':('论文.docx',output.getvalue(),'application/vnd.openxmlformats-officedocument.wordprocessingml.document')})
    assert response.status_code==200,response.text
    identifier=response.json()['data']['materialId']
    if confirmed:
        assert client.post(f'/api/v1/defense-materials/{identifier}/parse',headers=auth).status_code==200
        deadline=time.monotonic()+5
        while time.monotonic()<deadline:
            state=client.get(f'/api/v1/defense-materials/{identifier}/parse',headers=auth).json()['data']
            if state['status'] in ('review_required','failed'): break
            time.sleep(.02)
        assert state['status']=='review_required',state
        assert state['topic']=='校园能耗预测研究'
        response=client.post(f'/api/v1/defense-materials/{identifier}/confirm',headers=auth)
        assert response.status_code==200,response.text
    return identifier

def create_defense(client,auth,material_id,scene='thesis'):
    response=client.post('/api/v1/profiles',headers={**auth,'Idempotency-Key':uuid.uuid4().hex},json={
        'type':'defense','displayName':'答辩画像','detail':{'topic':'校园能耗预测研究'}})
    assert response.status_code==200,response.text
    body={'mode':'defense','scene':scene,'sceneConfig':{'topic':'校园能耗预测研究'},
          'profileId':response.json()['data']['profileId'],'materialIds':[material_id],
          'clientSessionId':uuid.uuid4().hex}
    return client.post('/api/v1/sessions',headers={**auth,'Idempotency-Key':uuid.uuid4().hex},json=body)

@pytest.mark.parametrize('scene',['thesis','research','course'])
def test_defense_complete_with_snapshot_and_report(client,auth,scene):
    identifier=material(client,auth)
    response=create_defense(client,auth,identifier,scene)
    assert response.status_code==200,response.text
    current=response.json()['data']; sid=current['sessionId']
    snapshot=current['materialSnapshots']
    assert snapshot[0]['parsedContent']['topic']=='校园能耗预测研究'
    assert client.delete('/api/v1/defense-materials/'+identifier,headers=auth).status_code==200
    assert client.get('/api/v1/sessions/'+sid,headers=auth).json()['data']['materialSnapshots']==snapshot
    for _ in range(10):
        accepted=send(client,auth,sid)
        journal=events(client,auth,sid,accepted['responseId'])
        assert journal[-1]['event']=='done'
        assert not any(e['event']=='error' for e in journal),journal
        current=client.get('/api/v1/sessions/'+sid,headers=auth).json()['data']
        if current['status']=='completed': break
    assert current['status']=='completed'
    report=client.get(f'/api/v1/sessions/{sid}/report',headers=auth).json()['data']
    assert report['mode']=='defense'
    assert {d['key'] for d in report['dimensions']}=={'topic_value','research_depth','expression','adaptability'}
    assert all(d['evidence'] for d in report['dimensions'])
    assert report['evaluationSource']=='demo'
    assert client.get('/api/v1/sessions?mode=defense',headers=auth).json()['data']['items'][0]['sessionId']==sid
    assert client.get('/api/v1/sessions?mode=interview',headers=auth).json()['data']['items']==[]
    weak=client.post(f'/api/v1/sessions/{sid}/weak-points',headers=auth,json={'dimensionKey':'research_depth'})
    assert weak.status_code==200,weak.text
    assert weak.json()['data']['mode']=='defense'
    assert len(client.get('/api/v1/weak-points?mode=defense',headers=auth).json()['data']['items'])==1

def test_material_ownership_confirmation_and_mode_validation(client,auth):
    identifier=material(client,auth,False)
    assert create_defense(client,auth,identifier).status_code==422
    other,_=account(client)
    assert client.get('/api/v1/defense-materials/'+identifier,headers=other).status_code==404
    assert client.get(f'/api/v1/defense-materials/{identifier}/file',headers=other).status_code==404
    assert client.get(f'/api/v1/defense-materials/{identifier}/file',headers=auth).status_code==200
    assert create_defense(client,other,identifier).status_code==404
    assert create_defense(client,auth,identifier,'employment').status_code==400
    assert client.get('/api/v1/defense-materials',headers=other).json()['data']['items']==[]

def test_pptx_text_extraction():
    output=BytesIO()
    with zipfile.ZipFile(output,'w') as archive:
        archive.writestr('ppt/slides/slide1.xml','<slide xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:t>研究主题</a:t></slide>')
    assert extract_text(output.getvalue(),'材料.pptx')=='研究主题'
