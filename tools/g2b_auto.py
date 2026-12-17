#!/usr/bin/env python3
"""나라장터 공식 OpenAPI 매일 자동 수집 → data/auto_g2b.json (공고 사이트가 직접 읽음)

출처: 공공데이터포털 '조달청_나라장터 입찰공고정보서비스' (https://www.data.go.kr/data/15129394/openapi.do)
  엔드포인트 https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoServc02 (용역)
  실측 규칙(nara-mcp API-NOTES 2026-11-22): 오퍼레이션 끝 '02' 필수, 조회기간 7일 이내, numOfRows ≤ 999,
  01 오류는 재시도, 취소공고는 ntceKindNm으로 거름, 같은 공고번호는 최신 차수만.
비공식 크롤링 아님(헌법 7조). 키는 환경변수 DATA_GO_KR_KEY(GitHub Actions Secret)로만 받는다 — 파일·로그에 쓰지 않음.
공개 데이터만 씀: 공고명·기관·금액·마감·링크. 지원 가능 판정·팀 메모는 넣지 않는다.

  python3 tools/g2b_auto.py                 # 실제 호출 (키 필요)
  python3 tools/g2b_auto.py --sample FILE   # 키 없이 샘플 응답으로 시험
"""
import json, os, re, sys, time, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))
BASE = 'https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoServc02'
OUT = os.path.join(os.path.dirname(__file__), '..', 'data', 'auto_g2b.json')
DAYS = 3          # 매일 돌지만 하루 빠져도 메우게 최근 3일
KEEP_DAYS = 14    # 마감 지난 뒤 14일까지 목록에 남김

# 사진·영상·행사 공고만 (제목 기준). 제외어가 있으면 버림.
INCLUDE = {
    '사진': ['사진', '촬영', '화보', '포토'],
    '영상': ['영상', '동영상', '유튜브', '홍보물 제작', '콘텐츠 제작', '드론', '스튜디오', '쇼츠', '숏폼', '다큐'],
    '행사기획': ['행사', '기념식', '박람회', '페스티벌', '축제', '시상식', '포럼'],
}
EXCLUDE = ['CCTV', 'cctv', '영상정보처리', '영상감시', '영상장비', '영상판독', '의료영상', '영상회의', '영상분석', '항공사진측량',
           '정사영상', '위성영상', '촬영장비', '유지보수', '청소', '경비', '급식', '공사', '설계', '감리', '측량', '임대',
           '수리', '주차', '통근버스', '판독', '운송', '폐기물', '대행사업', '수행사무', '시설관리', '운영관리', '관제', '감시',
           '실증', '해석', '모니터링', '재구성', '환경개선', '제작실 운영', 'CG', 'BI 개발']
# 12/17 요술 상시 규칙: 분야가 아예 다른 공고(출판·정기간행물·인쇄)만 뺌. 행사대행은 2027 신사업(행사 직접 기획·진행)이라 남김.
# 서류가 모자란 건(직생·업종 등록·확인서) 빼지 않음 → 보완 대상. SNS 운영·광고 콘텐츠도 남김.
PUB = ['소식지', '매거진', '저널', '간행물', '신문', '인쇄', '출판', '책자', '사보']
SHOOT = ['촬영', '중계', '카메라', '사진']
# 12/17 요술 상시 규칙: 전자시담·수의시담·다자간수의시담 = 계약대상자 이미 정해진 공고 → 아예 안 띄움
NO_METHOD = '시담'


CANCELED_NO = {'R26BK01899002'}  # 12/17 광안리어방축제 어방민속마을 조성(001차 취소공고 확인)


def shut(it):
    return any(NO_METHOD in str(it.get(k) or '') for k in ('bidMethdNm', 'cntrctCnclsMthdNm', 'sucsfbidMthdNm'))


def http_json(params, retries=2):
    q = urllib.parse.urlencode(params, safe='%')
    for k in range(retries + 1):
        try:
            with urllib.request.urlopen(BASE + '?' + q, timeout=30) as r:
                data = json.loads(r.read().decode('utf-8'))
        except Exception as e:  # 키가 들어간 URL은 출력하지 않는다
            err = ('01', type(e).__name__)
        else:
            head = data.get('response', {}).get('header', {})
            if str(head.get('resultCode')) == '00':
                body = data['response'].get('body') or {}
                items = body.get('items') or []
                if isinstance(items, dict):
                    items = items.get('item', [])
                    items = items if isinstance(items, list) else [items]
                return items, int(body.get('totalCount') or 0)
            h = data.get('OpenAPI_ServiceResponse', {}).get('cmmMsgHeader', {})
            err = (str(head.get('resultCode') or h.get('returnReasonCode') or '??'), head.get('resultMsg') or h.get('returnAuthMsg') or '')
        if err[0] != '01':
            break
        time.sleep(2 * (k + 1))
    raise RuntimeError(f'API 오류 {err[0]} {err[1]}')


def fetch(key):
    end = datetime.now(KST)
    start = (end - timedelta(days=DAYS - 1)).replace(hour=0, minute=0)
    items, page = [], 1
    while True:
        got, total = http_json({'serviceKey': key, 'type': 'json', 'numOfRows': 999, 'pageNo': page,
                                'inqryDiv': 1, 'inqryBgnDt': start.strftime('%Y%m%d%H%M'), 'inqryEndDt': end.strftime('%Y%m%d%H%M')})
        items += got
        if page * 999 >= total or not got:
            return items, total
        page += 1


def side_job(title, cat):
    """분야가 아예 다른 공고면 True (서류 부족은 해당 안 됨)"""
    if any(w in title for w in PUB):
        return True  # 출판·정기간행물·인쇄
    return False


def cat_of(title):
    if any(x in title for x in EXCLUDE):
        return None
    for cat, words in INCLUDE.items():
        if any(w in title for w in words):
            return None if side_job(title, cat) else cat
    return None


def won(v):
    try:
        n = int(float(str(v).replace(',', '')))
        return f'{n:,}원' if n else ''
    except ValueError:
        return ''


def dt(v):  # '2026-12-21 10:00:00' 또는 '202612211000'
    s = re.sub(r'\D', '', str(v or ''))
    return f'{s[:4]}-{s[4:6]}-{s[6:8]}' + (f' {s[8:10]}:{s[10:12]}' if len(s) >= 12 else '') if len(s) >= 8 else ''


def to_row(it, today):
    no, ord_ = it.get('bidNtceNo', ''), it.get('bidNtceOrd') or '000'
    title = (it.get('bidNtceNm') or '').strip()
    clse = dt(it.get('bidClseDt'))
    amt = [x for x in [('배정예산 ' + won(it.get('asignBdgtAmt'))) if won(it.get('asignBdgtAmt')) else '',
                       ('추정가격 ' + won(it.get('presmptPrce'))) if won(it.get('presmptPrce')) else ''] if x]
    return {
        'id': 'a' + re.sub(r'\W', '', no)[-10:] + ord_,
        'cat': cat_of(title), 'title': title,
        'org': it.get('dminsttNm') or it.get('ntceInsttNm') or '',
        'amount': ' / '.join(amt), 'unit': '',
        'work': it.get('srvceDivNm') or '',
        'deadline': clse[:10], 'deadline_text': ('입찰서 제출마감 ' + clse) if clse else '마감 확인 필요',
        'link': f'https://www.g2b.go.kr/link/PNPE027_01/single/?bidPbancNo={no}&bidPbancOrd={ord_}',
        'source': '나라장터 자동수집(공식 API)', 'region': '', 'bid_no': f'{no}-{ord_}',
        'day': today, 'docs': '', 'conds': ' / '.join(x for x in [it.get('cntrctCnclsMthdNm'), it.get('sucsfbidMthdNm'), it.get('bidMethdNm')] if x),
        'first_seen': today + 'T00:00:00+09:00', 'req': [],
        '_key': f"{no}-{ord_}|{clse[:10]}|{it.get('asignBdgtAmt') or it.get('presmptPrce') or ''}",  # 중복 키(공고루틴 기준 1)
    }


def main():
    today = datetime.now(KST).strftime('%Y-%m-%d')
    if '--sample' in sys.argv:
        items = json.load(open(sys.argv[sys.argv.index('--sample') + 1]))['response']['body']['items']
        total, mode = len(items), 'sample'
    else:
        key = os.environ.get('DATA_GO_KR_KEY', '').strip()
        if not key:
            print('키 없음(DATA_GO_KR_KEY) — 종료, 파일 안 바꿈'); return 0
        items, total = fetch(key); mode = 'api'
    # 취소공고가 나온 공고번호는 이전 차수까지 통째로 뺌 + 수동 제외 목록
    canceled = {i.get('bidNtceNo') for i in items if '취소' in (i.get('ntceKindNm') or '')} | CANCELED_NO
    items = [i for i in items if i.get('bidNtceNo') not in canceled and not shut(i)]
    best = {}
    for i in items:  # 같은 공고번호는 최신 차수만
        no = i.get('bidNtceNo')
        if no not in best or (i.get('bidNtceOrd') or '') > (best[no].get('bidNtceOrd') or ''):
            best[no] = i
    new = [r for r in (to_row(i, today) for i in best.values()) if r['cat']]
    old = json.load(open(OUT)).get('bids', []) if os.path.exists(OUT) else []
    cut = (datetime.now(KST) - timedelta(days=KEEP_DAYS)).strftime('%Y-%m-%d')
    merged = {}
    old = [r for r in old if NO_METHOD not in r.get('conds', '') and cat_of(r['title'])]
    old = [r for r in old if r['bid_no'].rsplit('-', 1)[0] not in canceled]  # 규칙 생기기 전 쌓인 것도 뺌
    for r in old + new:
        root = r['bid_no'].rsplit('-', 1)[0]
        prev = merged.get(root)
        if prev and prev['bid_no'] >= r['bid_no'] and prev['_key'] == r['_key']:
            continue  # 완전 중복
        if prev:  # 차수 올라감 또는 마감·금액 바뀜 → 갱신, 처음 본 날은 유지
            r = {**r, 'first_seen': prev['first_seen'], 'day': prev['day'], 'req': r.get('req') or prev.get('req', [])}  # 채록한 참가조건 유지
        merged[root] = r
    rows = sorted((r for r in merged.values() if not r['deadline'] or r['deadline'] >= cut), key=lambda r: r['deadline'] or '9999')
    if mode == 'sample' and '--write' not in sys.argv:
        print(json.dumps(rows, ensure_ascii=False, indent=1)[:3000])
    else:
        json.dump({'updated': datetime.now(KST).strftime('%Y-%m-%dT%H:%M+09:00'), 'source': BASE.split('/1230000')[0] + ' (조달청 나라장터 입찰공고정보서비스)',
                   'fetched': total, 'kept': len(rows), 'bids': rows}, open(OUT, 'w'), ensure_ascii=False, indent=1)
    print(f'{mode}: 받은 {total}건 → 사진·영상·행사 {len(new)}건 → 목록 {len(rows)}건')
    return 0


if __name__ == '__main__':
    sys.exit(main())
