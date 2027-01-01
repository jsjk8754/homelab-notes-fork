# 입자, 글꼴과 공유 자료의 출처

2026년 12월 31일에 화면을 새로 만들면서 정리했다. 이전 홈과 Tour의 구현 기록은 `git show 8fdc309:docs/particle-provenance.md`로 볼 수 있다.

## 입자 화면

배경의 물총새, 물고기, 글자, 물결, 그물, 깃털은 모두 이 저장소의 코드로 계산한 점이다. 사진, 3D 모델 파일, 외부 그래픽 라이브러리를 쓰지 않는다.

| 위치 | 맡은 일 |
| --- | --- |
| `assets/js/core/` | WebGL2 프로그램, 점의 움직임과 그리기, 번짐과 색 보정, 점 배열의 형식, 동작 줄이기 설정 |
| `assets/js/world/bird.js` | 몸의 단면, 관절이 있는 날개, 약 280장의 깃털, 깃털의 색. 몸 길이의 단위는 cm |
| `assets/js/world/script.js`, `ink.js` | 글꼴로 그린 글자에서 획의 중심을 찾아 깃대와 깃가지로 바꾸는 계산 |
| `assets/js/world/shoal.js`, `gate.js`, `pond.js`, `plume.js` | 물고기 223마리와 빛줄기, 페이지와 그물, 수면과 물기둥, 깃털과 그 속의 스펀지 구조 |
| `assets/js/world/builder.js` | 위의 형태를 Web Worker에서 점 배열로 만드는 진입점 |
| `assets/js/film/` | 홈의 장면과 카메라, 다른 페이지의 창, 스크롤과 선택지의 연결 |
| `assets/js/ui/light.js` | 제목을 이루는 먼지와 버튼의 불꽃 |

- 굴절 장면은 스넬의 법칙을 푼 위치를 쓴다. 물의 굴절률은 1.33으로 두었다.
- 스펀지 구조는 자이로이드 곡면으로 단순하게 나타낸 그림이다. 실제 깃털을 측정한 자료가 아니다.
- 물총새의 비율과 색은 화면에 맞게 정한 값이며 생물 표본을 측정한 결과가 아니다.

### 이전 화면에서 남은 것

[휴대폰에서도 선명한 입자 물총새](https://jsjk8754.github.io/homelab-notes-fork/notes/mobile-particles/) 글의 비교 실험은 당시 홈의 표본 계산을 그대로 실행한다. 그래서 `assets/js/density-study.js`, `assets/js/landing/`, `assets/js/morph.js`를 남겨 두었다. 이 파일들은 해당 글에서만 불러온다.

- `assets/art/kingfisher.png`는 이 사이트를 위해 이미지 생성 도구로 만든 흑백 물총새 자료다. Hugo가 배포용 JPEG를 만들고 원본 PNG는 배포하지 않는다.
- `assets/art/particle-study.png`는 [표본 계산 코드](https://github.com/helloalcedo/homelab-notes/blob/d527850fe3f4afde0a993252eb9a4ff38faca80e/assets/js/density-study.js)를 실행한 Canvas 2D 화면이다. 가로 390px, 세로 844px인 화면에서 픽셀 비율을 2로 놓은 표본 77,205개로 만들었다. 왼쪽은 전체, 오른쪽은 눈 주변의 4배 확대다. 스크립트나 그래픽을 사용할 수 없을 때 보여 준다.

이전 Tour의 장면 엔진은 사용자가 제공한 참고 자료(`video-site-replica/dist/`)의 구조를 참고했고, 그 자료의 라이선스는 확인하지 못했다. 해당 엔진(`particles.js`, `experience.js`, `scenes/`)과 스타일은 이번에 모두 지웠다. 새 엔진은 그 자료나 이전 엔진의 코드를 가져오지 않고 새로 썼다.

<a id="fonts"></a>

## 글꼴

세 글꼴 모두 SIL Open Font License 1.1이며 라이선스 문서는 `static/fonts/`에 있다. 외부 글꼴 서버를 쓰지 않는다.

| 글꼴 | 쓰임 | 가져온 곳 |
| --- | --- | --- |
| Pretendard Variable | 본문과 조작 요소 | npm `pretendard` 1.3.9 |
| Diphylleia | 한글 제목 | npm `@fontsource/diphylleia` 6.0.1 |
| Instrument Serif Italic | `Alcedo`, 숫자, 주제 이름 | 저장소에 있던 `static/fonts/instrument-italic.ttf` |

- `assets/fonts/`의 다섯 파일은 사이트에 실제로 나온 글자만 담은 WOFF2다. 화면은 이 파일을 먼저 받는다. `display-009.woff2`는 두 Diphylleia 원본에 없는 화살표(→)만 조각에서 옮긴 것이다. `script.woff2`는 기울임 글꼴이지만 `type.css`에 보통 글꼴로도 등록한다. WebKit은 보통 글꼴을 요청하면 기울임 글꼴을 쓰지 않아, 배경의 글자가 다른 글꼴로 그려지기 때문이다.
- `static/fonts/pretendard/`와 `static/fonts/diphylleia/`의 조각 185개는 위 패키지의 파일을 번호 이름으로 옮긴 것이다. 새 글에만 나오는 글자는 `assets/css/shards.css`가 이 조각에서 불러온다. 글꼴 파일을 다시 만들지 않아도 글은 올바르게 보인다.

### 글자 목록 갱신

사이트 문구가 많이 바뀌면 아래 순서로 `assets/fonts/`와 `assets/css/type.css`를 갱신한다. fontTools 4.69.1과 Brotli 1.2.1을 사용했다. 배포할 때는 두 도구와 원본 글꼴이 필요하지 않다.

```sh
fonts=$(mktemp -d)
npm pack --pack-destination "$fonts" pretendard@1.3.9 @fontsource/diphylleia@6.0.1
mkdir "$fonts/text" "$fonts/title"
tar -xzf "$fonts/pretendard-1.3.9.tgz" -C "$fonts/text"
tar -xzf "$fonts/fontsource-diphylleia-6.0.1.tgz" -C "$fonts/title"

hugo --environment production --destination "$fonts/site"
python3 scripts/subset_type.py \
  "$fonts/text/package/dist/public/variable/PretendardVariable.ttf" \
  "$fonts/title/package/files/diphylleia-korean-400-normal.woff2" \
  "$fonts/title/package/files/diphylleia-latin-400-normal.woff2" \
  "$fonts/site"
make check
```

스크립트는 두 한글 원본의 SHA-256이 아래 값과 다르면 중단한다.

| 파일 | SHA-256 |
| --- | --- |
| `PretendardVariable.ttf` | `3090ccde0442bb347aa7685d9ba8b17436a60682df6e8f92a9a670de14056e22` |
| `diphylleia-korean-400-normal.woff2` | `8394b55b86f5c92d173e63bed054b4cfb7d4b551ad602652008a506d7400a02f` |

## 공유 이미지와 PDF

- `static/alcedo-preview.png`와 `static/alcedo-portfolio.pdf`는 `scripts/print/make.mjs`로 만든다. 2026년 12월 31일에 Node.js용 Playwright 1.63.0과 Chromium 159로 만들었다. 그림은 홈의 첫 장면을 점 262,144개로 그린 정지 화면이다. PNG는 화소를 바꾸지 않고 용량만 줄였다. PDF는 공개 주소가 바뀌어 2027년 1월 1일에 같은 도구로 다시 만들었다.
- PDF 표지에서 수면 아래가 흰 종이로 흩어지는 부분은 같은 그림의 색을 뽑아 만든 점이다. 물고기 그림의 마릿수와 배포 검사 표는 `static/evidence/`의 JSON에서 읽는다. 나머지 문구는 `scripts/print/sheet.html`에 있다.
- PDF의 QR은 `qrcode` 1.5.4로 [홈 주소](https://jsjk8754.github.io/homelab-notes-fork/)를 인코딩한 도형이다. 200dpi로 출력한 화면에서 같은 주소로 읽히는 것을 확인했다. 실물 인쇄물은 미검증이다.
- `static/favicon.svg`는 물총새의 옆얼굴과 부리를 단순하게 그린 벡터 도형이다.

글의 결과나 링크를 바꾸면 PDF와 공유 이미지도 다시 만들고 함께 확인한다.
