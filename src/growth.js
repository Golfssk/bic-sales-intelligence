import Chart from 'chart.js/auto';
import { compareProducts, growthRate } from './growth-model.js';
import './growth.css';

const number = new Intl.NumberFormat('en-US', {maximumFractionDigits: 3});
const baht = new Intl.NumberFormat('en-US', {minimumFractionDigits:2, maximumFractionDigits:2});
const money = value => baht.format(value / 100);
const signed = value => (value > 0 ? '+' : '') + money(value);
const tone = value => value > 0 ? 'up' : value < 0 ? 'down' : '';
const percent = rate => rate === null ? '—' : (rate > 0 ? '+' : '') + rate.toFixed(1) + '%';
const monthNames = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const monthLabel = month => monthNames[Number(month.slice(5))-1] + ' ' + month.slice(0,4);
const quantities = period => [...period.quantities].map(([unit,qty]) => number.format(qty)+' '+unit).join(' + ') || '0';
const rateText = p => p.prior.sales === 0 && p.current.sales > 0 ? 'สินค้าใหม่' :
  percent(growthRate(p.current.sales,p.prior.sales));

function dayRanges(days) {
  const ranges = [];
  for (const day of days) {
    const last = ranges.at(-1);
    if (last && last.end + 1 === day) last.end = day;
    else ranges.push({start:day,end:day});
  }
  return ranges.map(({start,end}) => start === end ? start : start + '–' + end).join(', ');
}

function node(tag, text, style='') {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = style;
  return element;
}

function renderCards(container, report) {
  const {current, prior, delta, driver, contribution, restCurrent, restPrior} = report;
  const count = current.receipts.size;
  const oldCount = prior.receipts.size;
  function card(title, value, badge, detail, change) {
    const box = document.createElement('article');
    const foot = node('div','','pg-foot');
    foot.append(node('b',badge,tone(change)), node('span',detail));
    box.append(node('span',title),node('strong',value),foot);
    return box;
  }
  const share = contribution === null ? 'สัดส่วนเติบโตสุทธิ —' : contribution.toFixed(1)+'% ของยอดที่โตสุทธิ';
  container.replaceChildren(
    card('ยอดขายรวม VAT', '฿'+money(current.sales), percent(growthRate(current.sales,prior.sales)), signed(delta)+' บาท',delta),
    card('จำนวนบิลขาย', number.format(count), percent(growthRate(count,oldCount)), 'เดือนก่อน '+number.format(oldCount)+' บิล',count-oldCount),
    card('สินค้าที่เพิ่มยอดขายมากที่สุด', driver?.name ?? '—', driver ? signed(driver.delta)+' บาท' : '—', driver ? share : 'ไม่มีสินค้าเติบโต',driver?.delta),
    card('การเติบโตเมื่อไม่รวมอันดับ 1', driver ? percent(growthRate(restCurrent,restPrior)) : '—',
      driver ? signed(restCurrent-restPrior)+' บาท' : '—', driver ? 'ยอด ฿'+money(restCurrent) : '',restCurrent-restPrior)
  );
}

function drawChart(canvas, products, report, deltaOnly, excluded) {
  const root = canvas.closest('#productGrowth');
  const styles = getComputedStyle(root);
  const color = key => styles.getPropertyValue(key).trim();
  const prior = monthLabel(report.previous);
  const current = monthLabel(report.month);
  const datasets = deltaOnly
    ? [{label:'ส่วนต่าง', data:products.map(p=>p.delta/100), backgroundColor:color('--pg-green')}]
    : [{label:prior,data:products.map(p=>p.prior.sales/100),backgroundColor:color('--pg-slate')},
       {label:current,data:products.map(p=>p.current.sales/100),backgroundColor:color('--pg-green')}];
  const compact = canvas.parentElement.clientWidth < 640;
  const differences = {
    id:'growthValues',
    afterDatasetsDraw(chart) {
      if (compact) return;
      const {ctx, scales, chartArea} = chart;
      ctx.save();
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color('--pg-green');
      ctx.font = '600 13px Arial, sans-serif';
      products.forEach((item,index)=>{
        ctx.fillText(signed(item.delta),chartArea.right+100,scales.y.getPixelForTick(index));
      });
      ctx.restore();
    }
  };
  canvas.parentElement.style.height = (products.length * (deltaOnly ? 37 : 48) + 43)+'px';
  return new Chart(canvas,{
    type:'bar', plugins:[differences],
    data:{labels:products.map(p=>p.name),datasets},
    options:{
      layout:{padding:{right:compact?0:104}},
      indexAxis:'y', responsive:true, maintainAspectRatio:false, animation:false,
      interaction:{mode:'index', intersect:false},
      datasets:{bar:{borderRadius:4, maxBarThickness:deltaOnly ? 18 : 14, categoryPercentage:0.77}},
      scales:{
        x:{beginAtZero:true, border:{display:false}, grid:{color:color('--line')},
          ticks:{color:color('--muted'),maxTicksLimit:compact?4:8, callback:v=>'฿'+number.format(v)}},
        y:{grid:{display:false},border:{display:false},ticks:{autoSkip:false,color:color('--ink'),
          font:{size:compact?11:13,family:'Arial, sans-serif'},
          callback:(_,i)=>{
            const name = products[i].name;
            const limit = compact?13:38;
            return (i+(excluded?2:1))+'.  '+(name.length>limit?name.slice(0,limit)+'…':name);
          }}}
      },
      plugins:{
        legend:{display:false},
        tooltip:{displayColors:false, padding:13, bodySpacing:6, callbacks:{
          title:entries=>{
            const title = products[entries[0].dataIndex].name;
            return compact ? title.match(/.{1,30}/gu) : title;
          },
          label:entry=>{
            if (entry.datasetIndex !== 0) return '';
            const p = products[entry.dataIndex];
            return [prior+'   ฿'+money(p.prior.sales)+' · '+quantities(p.prior),
              current+'   ฿'+money(p.current.sales)+' · '+quantities(p.current),
              'ส่วนต่าง   '+signed(p.delta)+' บาท · '+rateText(p)];
          }
        }}
      }
    }
  });
}

export function initGrowth(api, anchor) {
  const root = document.createElement('section');
  root.id = 'productGrowth';
  root.hidden = true;
  root.innerHTML = `
    <div class="pg-header">
      <div><h3>Product Growth Comparison</h3><p id="pgPeriod"></p></div>
      <div class="pg-selects"><label>สาขา<select id="pgShop"></select></label><label>เดือนที่วิเคราะห์<select id="pgMonth"></select></label></div>
    </div>
    <p id="pgNotice" role="status"></p>
    <div id="pgBody" hidden>
      <div id="pgCards"></div>
      <section class="pg-box">
        <div class="pg-header"><h3 id="pgTitle">10 สินค้าที่เพิ่มยอดขายมากที่สุด</h3>
          <div class="pg-toggle" id="pgMode"><button type="button" aria-pressed="true">เดือนก่อน vs เดือนนี้</button><button type="button" aria-pressed="false">ส่วนต่างที่เติบโต (+บาท)</button></div>
        </div>
        <div class="pg-header pg-chart-meta"><div id="pgLegend"></div>
          <label class="pg-switch"><input type="checkbox" role="switch" id="pgExclude">ไม่รวมสินค้าอันดับ 1</label>
        </div>
        <div id="pgPlot"><canvas id="pgChart" role="img" aria-labelledby="pgTitle" aria-describedby="pgTable"></canvas></div>
        <p id="pgEmpty">ไม่มีสินค้าที่เติบโตในช่วงนี้</p>
      </section>
      <section class="pg-box">
        <div class="pg-header"><h3>อันดับสินค้า</h3>
          <div class="pg-toggle" id="pgRanks"><button type="button" aria-pressed="true">Top 10 เติบโตสูงสุด</button><button type="button" aria-pressed="false">Top 10 ลดลงมากที่สุด</button></div>
        </div>
        <div class="pg-scroll" tabindex="0"><table id="pgTable"><thead><tr><th>อันดับ</th><th>ชื่อสินค้า</th><th></th><th></th><th>ส่วนต่าง (บาท)</th><th>Growth (%)</th><th>Qty เดิม → ใหม่</th></tr></thead><tbody></tbody></table></div>
      </section>
      <section class="pg-box pg-alerts"><h3>เฝ้าระวังสินค้าขาดสต็อก</h3>
        <p>ตรวจ 10 สินค้าขายดีตามยอดบาทช่วงปัจจุบัน เมื่อยอดสุทธิเป็นศูนย์ติดต่อกันอย่างน้อย 2 วันที่ร้านมีข้อมูล</p>
        <div id="pgAlerts"></div>
      </section>
    </div>`;
  anchor.after(root);
  const find = id => root.querySelector('#'+id);
  const shop = find('pgShop');
  const month = find('pgMonth');
  const exclude = find('pgExclude');
  let chart, report, lastRows;
  let deltaOnly = false;
  let declines = false;

  function renderPlot() {
    chart?.destroy();
    chart = null;
    const products = report.gains.slice(exclude.checked ? 1 : 0);
    find('pgPlot').hidden = !products.length;
    find('pgEmpty').hidden = !!products.length;
    find('pgTitle').textContent = exclude.checked ? 'อันดับ 2–'+report.gains.length+' ตามยอดขายที่เพิ่มขึ้น' : 'Top 10 สินค้าที่เพิ่มยอดขายมากที่สุด';
    const legend = find('pgLegend');
    legend.replaceChildren();
    if (!deltaOnly) legend.append(node('span',monthLabel(report.previous),'prior'));
    legend.append(node('span',deltaOnly ? 'ส่วนต่าง (บาท)' : monthLabel(report.month),'current'));
    if (products.length) chart = drawChart(find('pgChart'),products,report,deltaOnly,exclude.checked);
  }

  function renderTable() {
    const table = find('pgTable');
    const headers = table.tHead.rows[0].cells;
    headers[2].textContent = monthLabel(report.previous)+' (฿)';
    headers[3].textContent = monthLabel(report.month)+' (฿)';
    const body = table.tBodies[0];
    body.replaceChildren();
    const products = declines ? report.losses : report.gains;
    products.forEach((p,i)=>{
      const tr = body.insertRow();
      const values = [i+1,p.name,money(p.prior.sales),money(p.current.sales),signed(p.delta),rateText(p),quantities(p.prior)+' → '+quantities(p.current)];
      values.forEach((value,index)=>{
        const cell = tr.insertCell();
        cell.textContent = value;
        if (index===4 || index===5) cell.className = tone(p.delta);
        if (index === 5 && value === 'สินค้าใหม่') cell.replaceChildren(node('span',value,'pg-new'));
      });
    });
    if (!products.length) {
      const cell = body.insertRow().insertCell();
      cell.colSpan = 7;
      cell.textContent = declines ? 'ไม่มีสินค้ายอดลดลงในช่วงนี้' : 'ไม่มีสินค้าเติบโตในช่วงนี้';
    }
  }

  function compare() {
    const rows = api.getData().rows.filter(row=>row.store===shop.value);
    const months = [...new Set(rows.map(r=>r.date.slice(0,7)))].sort().reverse();
    const selected = month.value;
    month.replaceChildren(...months.map(m=>new Option(monthLabel(m),m)));
    if (months.includes(selected)) month.value = selected;
    const notice = find('pgNotice');
    find('pgBody').hidden = true;
    find('pgPeriod').textContent = '';
    chart?.destroy();
    chart = null;
    report = null;
    if (!months.length) {
      notice.textContent = 'เชื่อมต่อข้อมูล POS เพื่อดูยอดขายเทียบเดือนก่อน';
      return;
    }
    report = compareProducts(rows,month.value);
    const {days, previous, observed, alerts, latestCount} = report;
    if (!days.length) {
      notice.textContent = 'ยังไม่มีข้อมูลวันที่ตรงกันกับ '+monthLabel(previous)+' กรุณาเลือกเดือนอื่นหรือนำเข้าข้อมูลเพิ่มเติม';
      return;
    }
    const period = dayRanges(days);
    find('pgPeriod').textContent = period+' '+monthLabel(report.month)+' เทียบ '+period+' '+monthLabel(previous)+' · '+days.length+' วัน · บาท รวม VAT · วันที่ '+observed.at(-1)+' '+monthLabel(report.month)+' มี '+number.format(latestCount)+' รายการ';
    notice.textContent = days.length === observed.at(-1) ? '' : 'เทียบเฉพาะวันที่มีข้อมูลทั้งสองเดือนถึงวันที่ '+observed.at(-1)+' ของเดือนที่เลือก';
    find('pgBody').hidden = false;
    exclude.checked = false;
    exclude.disabled = report.gains.length < 2;
    renderCards(find('pgCards'),report);
    renderPlot();
    renderTable();
    const list = find('pgAlerts');
    list.replaceChildren();
    if (!alerts.length) list.append(node('p','ไม่พบช่วงที่ยอดขายเป็นศูนย์ต่อเนื่องตามเกณฑ์'));
    if (alerts.length) list.append(node('p','ตรวจจำนวนคงเหลือและความครบถ้วนของยอดวันล่าสุดก่อนสรุปว่าสินค้าหมด'));
    for (const alert of alerts) {
      const item = node('div','','pg-alert');
      item.append(node('strong',alert.name),node('span',alert.start+'–'+alert.end+' '+monthLabel(report.month)+' · '+(alert.end-alert.start+1)+' วัน'+(alert.end === observed.at(-1) ? ' · ถึงวันล่าสุด' : '')));
      list.append(item);
    }
  }

  function update() {
    const {rows} = api.getData();
    if (root.hidden || rows === lastRows) return;
    lastRows = rows;
    const shops = new Map(rows.map(row=>[row.store,row.storeName || row.store]));
    const selected = shop.value;
    shop.replaceChildren(...[...shops].map(([id,label])=>new Option(label,id)));
    if (shops.has(selected)) shop.value = selected;
    else if (shops.has('00011')) shop.value = '00011';
    month.replaceChildren();
    compare();
  }
  function toggle(id, apply) {
    const buttons = [...find(id).querySelectorAll('button')];
    buttons.forEach((button,index)=>{
      button.onclick = ()=>{
        buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
        apply(index===1);
      };
    });
  }
  toggle('pgMode',value=>{deltaOnly=value;renderPlot()});
  toggle('pgRanks',value=>{declines=value;renderTable()});
  exclude.onchange = renderPlot;
  shop.onchange = month.onchange = compare;
  api.subscribe(update);
  window.matchMedia('(max-width: 760px)').addEventListener('change',()=>{
    if (!root.hidden && report?.days.length) renderPlot();
  });
  new MutationObserver(()=>{if (!root.hidden && report?.days.length) renderPlot()})
    .observe(document.documentElement,{attributes:true,attributeFilter:['data-appearance']});
  return visible=>{
    root.hidden = !visible;
    if (visible) {
      if (lastRows === api.getData().rows && report?.days.length) renderPlot();
      else update();
    }
  };
}
