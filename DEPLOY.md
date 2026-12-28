# 사자성어 십자말퍼즐 — 실행·배포 안내

## 1. 내 컴퓨터에서 미리 보기
이 폴더에서 정적 서버를 켜고 브라우저로 연다. (파일을 더블클릭해 `file://`로 열면 `fetch`가 막혀 동작하지 않는다.)
```bash
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000/
```

## 2. GitHub Pages에 올리기
공개 저장소 하나에 이 폴더의 파일을 그대로 올리면 된다. (저장소 이름 예: `sajaseong-crossword`)

### 2-1. Pickle(GitHub 연결)로 올릴 때
Pickle의 GitHub 연결(앱 설치)은 만들어진 저장소에만 쓸 수 있어서 **저장소를 새로 만드는 것**은 사용자가 GitHub에서 해야 한다.
1. 폰 브라우저에서 `https://github.com/new` → Repository name `sajaseong-crossword` → **Public**
   → **Add a README / .gitignore / license는 하나도 체크하지 말 것**(빈 저장소여야 그대로 push된다) → **Create repository**
2. `https://github.com/apps/pickle/installations/new` → 계정 선택 → **Only select repositories**에서 `sajaseong-crossword` 체크 → **Install/Save**
3. 이제 Pickle이 이 저장소에 쓸 수 있다. 준비해 둔 폴더(커밋까지 끝나 있음)에서 push만 하면 된다.
```bash
cd work/gh-sajaseong-crossword
git push -u origin main
```
(직접 올릴 때: 이 폴더의 파일들을 `git clone https://github.com/<계정>/sajaseong-crossword.git` 위치에 복사한 뒤
`git add -A && git commit -m "사자성어 십자말퍼즐 v1" && git push origin main`)

> Pickle GitHub 앱 권한에는 `pages`(Pages 켜기)와 저장소 생성 권한이 없다. 그래서 2-2의 Pages 스위치는 사용자가 직접 켠다.

### 2-2. 휴대폰에서 GitHub Pages 켜기 (폰 브라우저 로그인 상태)
1. `https://github.com/<계정>/sajaseong-crossword` 열기
2. 아래쪽 **Settings** 탭 → 왼쪽 메뉴 **Pages**
3. **Build and deployment → Source**: `Deploy from a branch`
4. **Branch**: `main` / 폴더 `/ (root)` 선택 → **Save**
5. 1~3분 뒤 `https://<계정>.github.io/sajaseong-crossword/` 가 열린다.
   (저장소 첫 화면 오른쪽 **About** 옆 톱니바퀴 → **Use your GitHub Pages website**로 주소를 바로 열 수 있다.)

## 3. 휴대폰에 앱처럼 설치 (안드로이드 크롬)
1. 위 주소를 크롬으로 연다
2. 오른쪽 위 **⋮** → **홈 화면에 추가** (또는 주소창의 설치 아이콘)
3. 홈 화면의 아이콘으로 열면 주소창 없는 앱 화면으로 뜨고, 한 번 열면 오프라인에서도 동작한다.

## 4. 업데이트할 때
- 파일을 고친 뒤 `git add -A && git commit -m "..." && git push origin main` → 1~2분 뒤 Pages에 반영
- `sw.js`의 `const CACHE = 'saja-crossword-v1'` 버전을 `v2`, `v3`…로 올리면 기기 캐시가 확실히 새것으로 바뀐다
- 홈 화면 앱은 완전히 껐다가 다시 열거나 당겨서 새로고침하면 새 버전이 보인다

## 5. 데이터 검증
```bash
python3 tools/verify.py
```
`data/puzzles.json`을 고친 뒤에는 반드시 실행해서 `0 FAIL`을 확인한다.

## 6. 저장된 기록 지우기
앱 안: 스테이지의 **초기화** 버튼은 그 스테이지만 비운다. 전체 기록을 지우려면
크롬 **설정 → 사이트 설정 → 저장용량**에서 이 사이트 데이터를 지우거나, 브라우저 콘솔에서
`localStorage.removeItem('sajaseong_crossword_v1')`을 실행한다.
