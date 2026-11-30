# 배포하지 않는 원본 에셋

`public/`에 두지 않아 빌드(`dist/`)에 들어가지 않는 원본 파일입니다.

| 파일 | 내용 |
| --- | --- |
| `fonts/pretendard-variable.woff2` | Pretendard 가변 글꼴 전체(2MB). `tools/subset-font.py`가 여기서 `public/assets/fonts/pretendard-subset.woff2`를 만듭니다. |
| `images/battlefield.png`, `images/battlefield-bg-alt.png` | 지금 화면에서 쓰지 않는 전장 배경 그림(7단계에서 빌드에서 뺌). |
| `images/battlefield-bg.png`, `images/board-7x8.png`, `images/characters/*.png` | 화면에 쓰는 그림의 원본 PNG. `tools/convert-images.py`가 `public/assets/`에 WebP를 만듭니다(보드는 무손실). |
| `images/vfx/*.png` | 전투 픽셀 연출 시트. [pixelfx](https://github.com/patch-gg/pixelfx)(MIT, 커밋 5294518)에서 `node tools/render.mjs <효과 id> --sheet`로 구운 것. `tools/convert-images.py`가 무손실 WebP로 바꾸고, 시트 정보는 `src/ui/art/vfx.ts`에 적는다. 라이선스 사본은 `public/assets/vfx/license-pixelfx.txt`. |
