# 큰 그림을 WebP로 바꾼다. 원본 PNG는 assets-src/images/에 두고(배포하지 않음), 결과는 public/assets/에 쓴다.
# 보드 그림은 칸 위치를 잰 그림이라 무손실로 바꾸고, 픽셀이 원본과 같은지 확인한다.
# 결과 목록(원본 해시·방식)은 docs/specs/images.json에 남긴다.
# 실행: pip install pillow && python3 tools/convert-images.py
import hashlib, json, pathlib
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets-src/images'
OUT = ROOT / 'public/assets'
ICON_SIZE = 128  # 기본 장비 아이콘 배포 크기(px)
# (원본, 결과, 방식): lossless=무손실, 숫자=손실 압축 품질
# v0.18.0 좌우 대치 전장: 보드(8열×7행, 투명 테두리)·안개 배경. 예전 board-7x8·battlefield-bg는 원본만 assets-src에 보관
JOBS = [
    ('board-side-8x7.png', 'board-side-8x7.webp', 'lossless'),
    ('battlefield-bg-fog.png', 'battlefield-bg-fog.webp', 85),
    ('characters/c01-nox.png', 'characters/c01-nox.webp', 88),
    ('characters/c01-nox-thumbnail.png', 'characters/c01-nox-thumbnail.webp', 88),
    # v0.22.0 컬렉션 카드 공통 프레임·이름표(사용자 제공 원본, 픽셀 그대로 무손실)
    ('cards/card-frame.png', 'cards/card-frame.webp', 'lossless'),
    ('cards/card-nameplate.png', 'cards/card-nameplate.webp', 'lossless'),
]
# 기본 장비 아이콘(v0.29.0, AUTOCHESS_BASIC_ITEM_ICONS 시안의 투명 PNG). 슬롯 최대 56px의 2배인 128px 투명 PNG로
# 줄인다('icon': Lanczos, 투명도를 미리 곱해 가장자리가 검게 번지지 않게). 생명의 수정·마나 결정·바람의 깃털은 맞는 그림이 없어 SVG 그대로
JOBS += [('items/' + n + '.png', 'items/' + n + '.png', 'icon') for n in ('ib01', 'ib02', 'ib03', 'ib05', 'ib07')]
# 전투 픽셀 연출 시트(tools/bake-vfx.mjs가 pixelfx에서 구운 것, MIT). 도트라 모두 무손실
JOBS += [('vfx/' + f.name, 'vfx/' + f.stem + '.webp', 'lossless') for f in sorted((SRC / 'vfx').glob('*.png'))]

report = {}
for source, target, mode in JOBS:
    src, out = SRC / source, OUT / target
    out.parent.mkdir(parents=True, exist_ok=True)
    image = Image.open(src)
    if mode == 'icon':
        assert image.mode == 'RGBA', source + ': 투명 PNG(RGBA)가 아님'
        small = image.convert('RGBa').resize((ICON_SIZE, ICON_SIZE), Image.LANCZOS, reducing_gap=3.0).convert('RGBA')
        small.save(out, 'PNG', optimize=True)
    elif mode == 'lossless':
        image.save(out, 'WEBP', lossless=True, quality=100, method=6, exact=True)
        back = Image.open(out).convert(image.mode)
        assert back.tobytes() == image.tobytes(), source + ': 무손실 변환 뒤 픽셀이 다름'
    else:
        image.save(out, 'WEBP', quality=mode, method=6, alpha_quality=100)
    report[target] = {
        'source': 'assets-src/images/' + source,
        'sourceSha256': hashlib.sha256(src.read_bytes()).hexdigest(),
        'size': list(image.size),
        'mode': mode,
    }
    print(f'{target}: {src.stat().st_size // 1024}KB → {out.stat().st_size // 1024}KB ({mode})')
(ROOT / 'docs/specs/images.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
