// 글자 상자를 줄로 묶고, 줄에서 품목과 가격을 뽑는다. backend/parse.py 와 같은 규칙이다
(function (root) {
  // 품목이 아닌 줄. 합계와 결제 쪽 낱말이다
  // 영수증은 글자 사이를 벌려 찍는 일이 많아(면 세 물 품) 글자 사이의 빈칸을 허용한다
  const sp = (words) => words.split('|').map(w => [...w].join('\\s*')).join('|');
  const SKIP = new RegExp(sp('합계|총액|총구매|부가세|과세|면세|물품|결제|카드|현금|받은|받을|거스름|사업자|대표|전화|영수증|감사|매장|일시|승인|포인트|적립|할인|쿠폰|주소|교환|환불|상품명|단가|수량|금액|계산원|바코드|가맹점|거래|단말기|판매금액|봉사료') + '|TEL|POS', 'i');
  const STOP = new RegExp(sp('합계|총액|결제금액|결제대상|받을금액|총구매|면세물품|과세물품|부가세|판매금액'));   // 이 줄부터는 품목이 끝난 것으로 본다
  const MINUS = /-\s*\d{1,3}(?:[,.]\s?\d{3})*\s*원?\s*$/;   // 끝이 빼기 금액인 줄은 할인이다. 품목이 아니다
  const PRICE = '\\d{1,3}(?:[,.]\\s?\\d{3})+|\\d{3,6}';
  const TAIL = new RegExp('(?:^|\\s)(' + PRICE + '|\\d{1,2})\\s*$');
  const HANGUL = /[가-힣]/;
  const rstrip = (s) => s.replace(/[ 원]+$/, '');

  // 글자 상자를 같은 높이끼리 한 줄로 묶는다. 영수증은 이름과 가격이 따로 잡히기 때문이다
  function groupLines(boxes) {
    const cells = boxes.map(b => ({ x: b.x, y: b.y + b.h / 2, h: b.h, t: b.text.trim(), s: b.score })).sort((a, b) => a.y - b.y);
    const lines = [];
    for (const c of cells) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(c.y - last.y) < 0.5 * Math.min(c.h, last.h)) {
        last.cells.push(c);
        last.y = last.cells.reduce((s, x) => s + x.y, 0) / last.cells.length; last.h = Math.max(last.h, c.h);
      } else lines.push({ y: c.y, h: c.h, cells: [c] });
    }
    return lines.map(ln => {
      const cs = ln.cells.sort((a, b) => a.x - b.x);
      return { text: cs.map(c => c.t).join('  '), score: Math.round(Math.min(...cs.map(c => c.s)) * 100) / 100 };
    });
  }

  // 줄 끝에 붙은 숫자들을 뒤에서부터 모은다. 예: 2,680  2  5,360
  function numbersAtEnd(text) {
    const nums = []; let rest = rstrip(text);
    for (;;) {
      const m = rest.match(TAIL);
      if (!m) break;
      nums.unshift(Number(m[1].replace(/\D/g, ''))); rest = rstrip(rest.slice(0, m.index));
    }
    return [rest.trim(), nums];
  }

  function cleanName(name) {
    name = name.replace(/^\s*(?:\d{1,3}\s*\*\s*|\d{1,3}[.)]?\s+|\d{3}(?=[가-힣A-Za-z(])|0\d(?=[가-힣(])|[*#▶·\-]+\s*)/, '');   // 앞의 순번과 기호. 02* 처럼 별표가 붙기도 한다
    name = name.replace(/\b\d{8,14}\b/g, '');                                                 // 바코드 숫자
    return name.replace(/^[ .\-_:|*]+|[ .\-_:|*]+$/g, '');
  }

  // 끝의 숫자들에서 금액과 수량을 고른다. 단가 × 수량 = 금액이면 그 셋으로 본다
  function priceQty(nums) {
    const big = nums.filter(n => n >= 100);
    if (!big.length) return [null, 1];
    const n = nums.length;
    if (n >= 3 && nums[n - 3] * nums[n - 2] === nums[n - 1] && nums[n - 2] > 0 && nums[n - 2] < 100) return [nums[n - 1], nums[n - 2]];
    return [big[big.length - 1], 1];
  }

  // 이름과 가격이 한 줄인 영수증과, 이름 아랫줄에 숫자가 오는 영수증을 둘 다 본다
  function parseItems(lines) {
    const items = []; let pending = null;
    const inRange = (p) => p >= 100 && p <= 500000;
    for (const ln of lines) {
      const text = ln.text.trim();
      if (!text) continue;
      if (STOP.test(text) && items.length) break;
      if (SKIP.test(text)) { pending = null; continue; }
      if (MINUS.test(text)) {   // 할인 줄은 품목이 아니다. 바로 앞 품목에서 그만큼 빼서 실제로 낸 값으로 맞추고, 기다리던 이름은 그대로 둔다
        const d = Number(text.match(/-\s*([\d,.\s]+)원?\s*$/)[1].replace(/\D/g, '')), last = items[items.length - 1];
        if (last && !pending && d > 0 && d < last.price) { last.price -= d; last.discount = (last.discount || 0) + d; }
        continue;
      }
      if (/[:：]/.test(text.replace(/\d{1,2}:\d{2}/g, ''))) { pending = null; continue; }   // 이름표: 값 꼴의 줄(합 계: 130,000, Tel:042)은 품목이 아니다. 시각의 쌍점은 빼고 본다
      let [name, nums] = numbersAtEnd(text);
      name = cleanName(name);
      const [price, qty] = priceQty(nums);
      const hasName = HANGUL.test(name);
      if (hasName && price && inRange(price)) { items.push({ raw: name, price, qty, score: ln.score }); pending = null; }
      else if ((hasName || (ln.score < 0.6 && /[A-Za-z가-힣]/.test(name))) && !price) pending = { raw: name, score: ln.score };   // 이름만 있는 줄. 다음 줄의 숫자를 기다린다
      else if (!hasName && price && pending && inRange(price)) { items.push({ raw: pending.raw, price, qty, score: Math.min(pending.score, ln.score) }); pending = null; }
      else if (!hasName && price && inRange(price) && nums.length >= 1 && !/[:/\-]/.test(name)) { items.push({ raw: '', price, qty, score: 0 }); pending = null; }   // 가격만 읽은 줄. 이름을 비워 둔 채 넘겨 사용자가 채우게 한다
      else pending = null;
    }
    return items;
  }

  const api = { groupLines, parseItems };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BaroParse = api;
})(typeof self !== 'undefined' ? self : this);
