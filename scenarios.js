'use strict';

// ─── РОЛИ ───────────────────────────────────────────────────────────────────
const ROLES = {
  exporter:    { id:'exporter',    name:'Экспортёр',    emoji:'🏭', color:'#2563eb', desc:'Управляет сделкой: переговоры, цена, контракт, претензии, финальные решения.' },
  logistician: { id:'logistician', name:'Логист',       emoji:'🚚', color:'#d97706', desc:'Отвечает за транспорт, маршруты, перевозчиков, упаковку и страхование груза.' },
  financier:   { id:'financier',   name:'Финансист',    emoji:'💰', color:'#7c3aed', desc:'Контролирует оплату, валютные риски, таможенные платежи и финансовые условия.' },
  customs:     { id:'customs',     name:'Таможенный брокер', emoji:'🛃', color:'#16a34a', desc:'Классифицирует товар, оформляет декларации, работает с разрешениями и документами.' },
};
const ROLE_ORDER = ['exporter','logistician','financier','customs'];

// ─── ШАБЛОНЫ СДЕЛОК ──────────────────────────────────────────────────────────
const TEMPLATES = [
  {
    id:'elec_de', icon:'📱', title:'Экспорт электроники в Германию',
    good:'смартфоны {model}', goodShort:'Электроника',
    hsBase:'8517.12.0', currency:'EUR', baseValue:120000,
    buyer:{name:'Muster GmbH', country:'DE', city:'Берлин', region:'EU'},
    seller:{name:'ООО «ТехноЭкспорт»', country:'RU', city:'Москва'},
    demand:'CIF, аккредитив, срок ≤ 18 дней',
    risk:'medium', transport:['truck','rail','air'],
    models:['X Pro 256GB','Ultra 512GB','Lite 128GB','Pro Max 1TB'],
    qtys:[300,400,500,600], vatExport:0,
  },
  {
    id:'furniture_kz', icon:'🪑', title:'Экспорт мебели в Казахстан (ЕАЭС)',
    good:'офисная мебель ({model})', goodShort:'Мебель',
    hsBase:'9403.30.0', currency:'RUB', baseValue:4500000,
    buyer:{name:'KazOffice LLP', country:'KZ', city:'Алматы', region:'EAEU'},
    seller:{name:'ООО «МебельПро»', country:'RU', city:'Воронеж'},
    demand:'DAP Алматы, оплата в рублях, без таможни ЕАЭС',
    risk:'low', transport:['truck','rail'],
    models:['серия А300','серия Комфорт','серия Бизнес'],
    qtys:[40,50,60,80], vatExport:0,
    eaeu:true,
  },
  {
    id:'machinery_cn', icon:'⚙️', title:'Импорт оборудования из Китая',
    good:'токарные станки {model}', goodShort:'Оборудование',
    hsBase:'8457.10.1', currency:'USD', baseValue:200000,
    buyer:{name:'АО «МашПром»', country:'RU', city:'Екатеринбург', region:'RU'},
    seller:{name:'Jiangsu Heavy Co.', country:'CN', city:'Нанкин'},
    demand:'CIF Владивосток, предоплата 30% + аккредитив',
    risk:'high', transport:['sea','rail','air'],
    models:['CNC-3000','BT-5000','HeavyCut X2','PrecisionTurn 400'],
    qtys:[2,3,4,5], vatExport:20,
    isImport:true,
  },
  {
    id:'pharma_fr', icon:'💊', title:'Экспорт фармсырья во Францию',
    good:'субстанция {model} (API)', goodShort:'Фарм. субстанция',
    hsBase:'2941.90.0', currency:'EUR', baseValue:95000,
    buyer:{name:'PharmaCorp SAS', country:'FR', city:'Лион', region:'EU'},
    seller:{name:'ООО «БиоФарм»', country:'RU', city:'Санкт-Петербург'},
    demand:'EXW или FCA, обязателен сертификат GMP',
    risk:'high', transport:['air','truck'],
    models:['амоксициллин','ибупрофен','метформин','азитромицин'],
    qtys:[500,800,1000,1200], vatExport:0,
    needsGMP:true,
  },
  {
    id:'grain_ae', icon:'🌾', title:'Экспорт зерна в ОАЭ',
    good:'пшеница 3 класс', goodShort:'Зерно',
    hsBase:'1001.99.0', currency:'USD', baseValue:60000,
    buyer:{name:'Gulf Grain LLC', country:'AE', city:'Дубай', region:'MENA'},
    seller:{name:'АО «АгроЭкспорт»', country:'RU', city:'Краснодар'},
    demand:'FOB Новороссийск, аккредитив, фитосертификат',
    risk:'medium', transport:['sea'],
    models:['партия А','партия Б','партия В'],
    qtys:[1000,1500,2000,2500], vatExport:0,
    needsPhyto:true,
  },
];

const EVENTS = [
  {id:'fx_drop',    title:'📉 Курс упал на 3–4%',       desc:'Рублёвая выручка снизилась из-за падения курса валюты.',        prob:.32, eff:{profit:-4500,delay:0,rep:0},   neg:true,  phase:1},
  {id:'customs_delay',title:'🛃 Дополнительный досмотр', desc:'Таможня назначила углублённый контроль. +3 дня, сборы.',       prob:.28, eff:{profit:-700,delay:3,rep:-5},  neg:true,  phase:3},
  {id:'carrier_strike',title:'🚛 Забастовка водителей',  desc:'Европейские перевозчики бастуют. Нужен альтернативный маршрут.',prob:.18, eff:{profit:-1200,delay:2,rep:0},  neg:true,  phase:2},
  {id:'good_rate',  title:'📈 Выгодный курс конвертации',desc:'Банк предложил хороший курс — дополнительная прибыль.',        prob:.22, eff:{profit:900,delay:0,rep:0},    neg:false, phase:1},
  {id:'doc_error',  title:'📄 Ошибка в документах',      desc:'Банк вернул пакет — опечатка в реквизитах. +2 дня.',            prob:.22, eff:{profit:-1500,delay:2,rep:-8}, neg:true,  phase:3},
  {id:'port_cong',  title:'⚓ Перегруженность порта',    desc:'Задержка погрузки в порту отправки на 2 дня.',                  prob:.20, eff:{profit:-400,delay:2,rep:-3}, neg:true,  phase:2},
  {id:'repeat_order',title:'🤝 Допзаказ от покупателя', desc:'Партнёр доволен и предлагает расширить партию (+15% бонус).',   prob:.18, eff:{profit:2000,delay:0,rep:12},  neg:false, phase:4},
  {id:'sanctions',  title:'🔒 Compliance-проверка банка',desc:'Банк запросил допдокументы по санкционному комплаенсу. +1 день.',prob:.15, eff:{profit:-300,delay:1,rep:0},  neg:true,  phase:1},
  {id:'cargo_dmg',  title:'💥 Частичное повреждение',    desc:'При погрузке повреждено 2% товара. Страховка покрывает.',       prob:.12, eff:{profit:-500,delay:1,rep:-4}, neg:true,  phase:2},
  {id:'early_payment',title:'⚡ Покупатель платит досрочно',desc:'Платёж пришёл на 5 дней раньше — меньше кассового разрыва.',prob:.14, eff:{profit:300,delay:-1,rep:5},   neg:false, phase:4},
];

function pick(a){return a[Math.floor(Math.random()*a.length)];}
function rnd(mn,mx){return Math.floor(Math.random()*(mx-mn+1))+mn;}
function fmt(n,cur){const s=cur==='RUB'?'₽':cur==='USD'?'$':'€';return s+Math.abs(Math.round(n)).toLocaleString('ru');}

function generateScenario(){
  const t=pick(TEMPLATES);
  const qty=pick(t.qtys);
  const model=pick(t.models||['Стандарт']);
  const variance=rnd(-8,12)/100;
  const cv=Math.round(t.baseValue*(1+variance)/1000)*1000;
  const urgency=pick(['normal','urgent','flexible']);
  const deadline=urgency==='urgent'?rnd(10,14):urgency==='normal'?rnd(18,28):rnd(30,45);
  return {
    ...t,
    good:t.good.replace('{model}',model),
    qty,model,cv,urgency,deadline,
    profit:0,delay:0,rep:100,penalty:0,
    decisions:[],events:[],triggeredEvents:[],
    phase:0,completed:false,
  };
}

// ─── 18 ЭТАПОВ ───────────────────────────────────────────────────────────────
// role: кто ведёт этап | joint: нужно ли согласование второй роли
// block: 1-5 (блок сделки)

function buildPhases(sc){
  const v=sc.cv, cur=sc.currency;
  const f=(n)=>fmt(n,cur);
  const isImport=!!sc.isImport;
  const isEAEU=!!sc.eaeu;

  return [
    // ══════ БЛОК 1: ПОДГОТОВКА ══════
    {
      id:'market_research', block:1, blockName:'Подготовка',
      title:'Этап 1 — Анализ рынка и проверка партнёра',
      role:'exporter', joint:false,
      desc:`Перед заключением сделки нужно оценить ${isImport?'поставщика':'покупателя'} и рыночные условия.`,
      hint:'Полная проверка снижает риск неплатежа/недопоставки. Базовая — быстрее, но менее надёжна. Отказ от проверки — серьёзный риск.',
      opts:[
        {id:'full',   lbl:'Полная проверка: кредитный отчёт + рекомендации (3 дня, '+f(800)+')', eff:{profit:-800,delay:1,rep:10},   expl:'Детальная верификация. Партнёр надёжен. +10 к репутации — уверенность в сделке.', good:true},
        {id:'basic',  lbl:'Базовая проверка по открытым реестрам (бесплатно)',                   eff:{profit:0,delay:0,rep:3},          expl:'Партнёр не числится в чёрных списках, но детали платёжеспособности неизвестны.'},
        {id:'skip',   lbl:'Пропустить — нет времени',                                             eff:{profit:500,delay:-1,rep:-10},     expl:'Экономия времени, но принят риск неплатежа. −10 к репутации.'},
      ],
    },
    {
      id:'price_negotiation', block:1, blockName:'Подготовка',
      title:'Этап 2 — Переговоры о цене',
      role:'exporter', joint:true, jointWith:'financier',
      jointDesc:'Финансист должен проверить рентабельность скидки перед согласием.',
      desc:`${isImport?'Поставщик':'Покупатель'} просит скидку 7% (${f(Math.round(v*0.07))}). Обсудите с Финансистом и примите решение.`,
      hint:'Экспортёр ведёт переговоры — Финансист контролирует маржу. Договоритесь в чате, затем проголосуйте.',
      opts:[
        {id:'full_disc',  lbl:`Полная скидка 7% (−${f(Math.round(v*0.07))})`,                    eff:{profit:-Math.round(v*.07),delay:0,rep:12},     expl:'Покупатель доволен, репутация растёт. Но прибыль заметно сократилась.'},
        {id:'half_disc',  lbl:`Скидка 3% + бесплатная доставка (−${f(Math.round(v*0.03)+900)})`, eff:{profit:-Math.round(v*.03)-900,delay:0,rep:8},   expl:'Компромисс принят. Умеренные потери при сохранении отношений.', good:true},
        {id:'no_disc',    lbl:'Отказать — цена окончательная',                                    eff:{profit:0,delay:2,rep:-5},                       expl:'Покупатель просит дополнительное время. +2 дня к переговорам.'},
      ],
    },
    {
      id:'incoterms', block:1, blockName:'Подготовка',
      title:'Этап 3 — Условия поставки (Incoterms 2020)',
      role:'exporter', joint:true, jointWith:'logistician',
      jointDesc:'Логист оценивает логистические возможности, Экспортёр финализирует в контракте.',
      desc:`Согласуйте Incoterms. Требование ${isImport?'вашей компании':'покупателя'}: "${sc.demand}".`,
      hint:'Incoterms определяет кто несёт расходы и риски на каждом участке пути. Обсудите с Логистом.',
      opts:[
        {id:'EXW', lbl:'EXW — покупатель забирает со склада',               eff:{profit:2000,delay:0,rep:-5},  expl:'Минимум ответственности продавца. Экономия, но покупатель принимает все риски с места.'},
        {id:'FCA', lbl:'FCA — риск после передачи первому перевозчику',      eff:{profit:-500,delay:0,rep:3},   expl:'Современная замена FOB для контейнерных перевозок. Баланс ответственности.'},
        {id:'FOB', lbl:'FOB — риск переходит на борту в порту отправки',     eff:{profit:-800,delay:0,rep:4},   expl:'Классика для морских перевозок. Продавец несёт ответственность до погрузки на судно.'},
        {id:'CIF', lbl:'CIF — продавец оплачивает фрахт и страховку',        eff:{profit:-3500,delay:0,rep:8},  expl:'Продавец организует доставку и страховку до порта назначения.', good:sc.preferredIncoterms?.includes('CIF')},
        {id:'DAP', lbl:'DAP — доставка до склада покупателя',                eff:{profit:-5000,delay:1,rep:12}, expl:'Максимальный сервис: доставка до двери покупателя.', good:sc.preferredIncoterms?.includes('DAP')},
      ],
    },
    {
      id:'payment_terms', block:1, blockName:'Подготовка',
      title:'Этап 4 — Инструмент и условия оплаты',
      role:'financier', joint:true, jointWith:'exporter',
      jointDesc:'Финансист выбирает инструмент — Экспортёр согласовывает с покупателем.',
      desc:`Сумма ${f(v)}. Согласуйте инструмент оплаты и сроки.`,
      hint:'L/C защищает от неплатежа. Предоплата — риск для покупателя. Open account — риск кассового разрыва для продавца.',
      opts:[
        {id:'prepay',    lbl:'100% предоплата',                                          eff:{profit:-Math.round(v*.02),delay:3,rep:-8}, expl:'Безопасно для продавца, но покупатель требует скидку 2% и берёт время.'},
        {id:'lc_sight',  lbl:'Аккредитив до востребования (L/C Sight)',                  eff:{profit:-1800,delay:0,rep:8},               expl:'Банк платит при предъявлении документов. Комиссия ~1.5%. Надёжно.', good:true},
        {id:'lc_usance', lbl:'Аккредитив с отсрочкой 30 дней (L/C Usance)',             eff:{profit:-900,delay:0,rep:5},                expl:'Покупатель получает 30 дней после поставки. Вы немного ждёте.'},
        {id:'open',      lbl:'Открытый счёт: оплата через 60 дней',                     eff:{profit:2000,delay:0,rep:12},               expl:'Покупатель платит надбавку, но вы кредитуете его на 60 дней — риск кассового разрыва.'},
      ],
    },
    {
      id:'contract_signing', block:1, blockName:'Подготовка',
      title:'Этап 5 — Подписание контракта',
      role:'exporter', joint:false,
      desc:'Выберите форму и арбитражную оговорку контракта.',
      hint:'Арбитраж ICC — международный стандарт. МКАС — дешевле для российских споров. Без арбитражной оговорки — только национальные суды.',
      opts:[
        {id:'icc',   lbl:'ICC Париж — международный арбитраж (стоимость '+f(1500)+')',  eff:{profit:-1500,delay:0,rep:10}, expl:'Признаётся во всех юрисдикциях. Покупатель доволен — это рыночный стандарт.', good:true},
        {id:'mkas',  lbl:'МКАС при ТПП РФ (стоимость '+f(600)+')',                     eff:{profit:-600,delay:0,rep:5},   expl:'Хорошо для российского права, но европейские партнёры предпочитают ICC.'},
        {id:'local', lbl:'Местные суды (без арбитражной оговорки)',                    eff:{profit:0,delay:1,rep:-8},     expl:'Риск! Без арбитражной оговорки урегулирование споров будет долгим и дорогим.'},
      ],
    },
    // ══════ БЛОК 2: ЛОГИСТИКА ══════
    {
      id:'transport_mode', block:2, blockName:'Логистика',
      title:'Этап 6 — Выбор вида транспорта',
      role:'logistician', joint:false,
      desc:`Груз: ${sc.good}, ${sc.qty} ${sc.goodShort==='Зерно'?'тонн':'шт.'}. Дедлайн покупателя: ${sc.deadline} дней. Доступные виды: ${(sc.transport||['truck']).join(', ')}.`,
      hint:'Авто: дёшево, 7–10 дней. Ж/д: быстрее для дальних. Море: дёшево, медленно. Авиа: быстро, дорого. Мультимодаль: баланс.',
      opts:[
        {id:'truck',      lbl:'Автодоставка (7–10 дней, '+f(2200)+')',               eff:{profit:-2200,delay:0,rep:0},   expl:'Стандарт для Европы. Надёжно, предсказуемо.', good:sc.deadline>=14&&sc.transport.includes('truck')},
        {id:'rail',       lbl:'Ж/д контейнер (5–7 дней, '+f(2800)+')',               eff:{profit:-2800,delay:-1,rep:3},  expl:'Быстрее авто на 1–2 дня, подходит для дальних маршрутов.', good:sc.transport.includes('rail')},
        {id:'sea',        lbl:'Морской контейнер (18–25 дней, '+f(1200)+')',          eff:{profit:-1200,delay:3,rep:-2},  expl:'Самый дешёвый, но медленный. Только при запасе по срокам.', good:sc.transport.includes('sea')&&sc.deadline>=25},
        {id:'air',        lbl:'Авиа (2–3 дня, '+f(9500)+')',                          eff:{profit:-9500,delay:-3,rep:8},  expl:'Дорого. Оправдано при жёстком дедлайне или срочных поставках.'},
        {id:'multimodal', lbl:'Мультимодаль ж/д + авто (6–8 дней, '+f(2500)+')',     eff:{profit:-2500,delay:-1,rep:5},  expl:'Баланс цены и скорости. Хорошо для дальних маршрутов.'},
      ].filter(o=>{
        if(o.id==='sea'&&!sc.transport.includes('sea'))return false;
        if(o.id==='air'&&!sc.transport.includes('air'))return false;
        return true;
      }),
    },
    {
      id:'carrier_choice', block:2, blockName:'Логистика',
      title:'Этап 7 — Выбор перевозчика',
      role:'logistician', joint:true, jointWith:'financier',
      jointDesc:'Логист выбирает перевозчика — Финансист одобряет бюджет.',
      desc:'Три перевозчика прислали коммерческие предложения. Логист рекомендует, Финансист согласовывает бюджет.',
      hint:'Премиум-перевозчик дороже, но гарантирует срок. Бюджетный — риск задержки. Стандартный — золотая середина.',
      opts:[
        {id:'premium',  lbl:'Премиум: GPS-трекинг, гарантия срока ('+f(3800)+')',  eff:{profit:-3800,delay:-1,rep:6},  expl:'Дорого, но срок и трекинг гарантированы. Клиент всегда знает статус.', good:true},
        {id:'standard', lbl:'Стандартный перевозчик ('+f(2400)+')',                eff:{profit:-2400,delay:0,rep:0},   expl:'Нормальная доставка без гарантий. Разумный выбор для большинства грузов.'},
        {id:'budget',   lbl:'Бюджетный перевозчик ('+f(1400)+')',                  eff:{profit:-1400,delay:2,rep:-5},  expl:'Дёшево, но +2 дня к сроку и риск задержек без предупреждения.'},
      ],
    },
    {
      id:'packaging', block:2, blockName:'Логистика',
      title:'Этап 8 — Упаковка и маркировка',
      role:'logistician', joint:false,
      desc:'Выберите стандарт упаковки и маркировки груза для международной перевозки.',
      hint:'Упаковка влияет на сохранность, страховку и прохождение таможни. ISPM-15 обязательна для деревянной тары в большинстве стран.',
      opts:[
        {id:'export_pack', lbl:'Экспортная упаковка ISPM-15 + все маркировки ('+f(600)+')', eff:{profit:-600,delay:0,rep:5},   expl:'Полное соответствие международным требованиям. Таможня пропустила без замечаний.', good:true},
        {id:'standard',    lbl:'Стандартная упаковка без ISPM ('+f(250)+')',                eff:{profit:-250,delay:1,rep:-3},  expl:'Сэкономили, но таможня запросила дополнительную проверку. +1 день.'},
        {id:'minimal',     lbl:'Минимальная упаковка ('+f(100)+')',                         eff:{profit:-100,delay:0,rep:-8},  expl:'Риск повреждения груза и проблем на таможне. −8 к репутации.'},
      ],
    },
    {
      id:'insurance', block:2, blockName:'Логистика',
      title:'Этап 9 — Страхование груза',
      role:'financier', joint:false,
      desc:`Груз стоит ${f(v)}. Выберите тип страхового покрытия.`,
      hint:'ICC-A — всесторонние риски. ICC-B/C — ограниченный набор. Без страховки при потере груза — убыток в полную стоимость.',
      opts:[
        {id:'none',     lbl:'Не страховать (экономия '+f(600)+')',                     eff:{profit:600,delay:0,rep:-8},   expl:'Крайне рискованно! Потеря груза = убыток '+f(v)+'. Не рекомендуется.'},
        {id:'icc_c',    lbl:'ICC-C: ограниченные риски ('+f(380)+')',                  eff:{profit:-380,delay:0,rep:2},   expl:'Минимальное покрытие. Только гибель и повреждение.'},
        {id:'icc_a',    lbl:'ICC-A: все риски, покрытие 110% ('+f(720)+')',             eff:{profit:-720,delay:0,rep:6},   expl:'Полное покрытие всех рисков. Промышленный стандарт.', good:true},
        {id:'extended', lbl:'Расширенное: все риски + задержки + форс-мажор ('+f(1100)+')', eff:{profit:-1100,delay:0,rep:9}, expl:'Максимум: всё включено, даже задержки и политические риски.'},
      ],
    },
    // ══════ БЛОК 3: ТАМОЖНЯ ══════
    {
      id:'hs_classification', block:3, blockName:'Таможня',
      title:'Этап 10 — Классификация по ТН ВЭД',
      role:'customs', joint:false,
      desc:`Определите точный код ТН ВЭД для ${sc.goodShort.toLowerCase()}. Базовый код: ${sc.hsBase}xxx.`,
      hint:'Предварительное решение таможни (ПКР) исключает споры. Ошибка классификации = штраф 50–200% от пошлин + задержка.',
      opts:[
        {id:'ruling',  lbl:'Предварительное классификационное решение ФТС (4 дня, '+f(800)+')', eff:{profit:-800,delay:4,rep:12},  expl:'Официальное решение ФТС. Гарантия отсутствия споров с таможней.', good:true},
        {id:'broker',  lbl:'Доверить опытному брокеру ('+f(1000)+')',                          eff:{profit:-1000,delay:0,rep:7},   expl:'Брокер с опытом применяет код верно. Надёжно и быстро.'},
        {id:'self',    lbl:'Самостоятельно по описанию товара',                                eff:{profit:0,delay:0,rep:-3},      expl:'Риск ошибки классификации. Если таможня не согласится — штраф и КТС.'},
      ],
    },
    {
      id:'export_license', block:3, blockName:'Таможня',
      title:'Этап 11 — Лицензирование и разрешения',
      role:'customs', joint:true, jointWith:'exporter',
      jointDesc:'Таможенный брокер проверяет требования — Экспортёр получает документы.',
      desc:`Проверьте, нужны ли лицензии и специальные разрешения для ${sc.goodShort.toLowerCase()} в ${sc.buyer.country}.${sc.needsGMP?' Покупатель требует сертификат GMP.':''}${sc.needsPhyto?' Требуется фитосанитарный сертификат.':''}`,
      hint:'Ряд товаров требует экспортной лицензии (двойное назначение, фармацевтика, зерно). Лучше проверить заранее.',
      opts:[
        {id:'full',    lbl:'Полная проверка + получить все сертификаты (2 дня, '+f(1200)+')', eff:{profit:-1200,delay:2,rep:10},  expl:'Все требования выполнены. Таможня прошла без вопросов.', good:true},
        {id:'basic',   lbl:'Базовая проверка по открытым источникам',                       eff:{profit:0,delay:0,rep:2},        expl:'Основные требования выполнены. Риск пропустить специфические.'},
        {id:'skip',    lbl:'Пропустить — очевидно лицензий не нужно',                       eff:{profit:300,delay:-1,rep:-12},   expl:'Если обнаружат на таможне — остановка груза и штраф. −12 к репутации.'},
      ],
    },
    {
      id:'customs_value', block:3, blockName:'Таможня',
      title:'Этап 12 — Таможенная стоимость',
      role:'financier', joint:true, jointWith:'customs',
      jointDesc:'Финансист рассчитывает — Таможенный брокер проверяет соответствие документам.',
      desc:`Задекларируйте таможенную стоимость. Контракт: ${f(v)}.${isImport?' Пошлина 10%, НДС 20%.':(isEAEU?' В ЕАЭС — без пошлин.':' Вывозная пошлина 0%, НДС 0%.')}`,
      hint:'Заниженная ТС → корректировка таможни + штраф 2× доначисления. Законные вычеты (скидки, роялти) — допустимы при наличии обоснования.',
      opts:[
        {id:'full_declare', lbl:'Задекларировать полную стоимость без корректировок',      eff:{profit:0,delay:0,rep:8},              expl:'Честная декларация. Таможня пропустила без замечаний.', good:true},
        {id:'undervalue',   lbl:'Занизить ТС на 15% ('+f(Math.round(v*.15))+'экономия?)', eff:{profit:-Math.round(v*.05),delay:4,rep:-18},expl:'Таможня провела КТС. Доначисление + штраф. Потеря репутации.'},
        {id:'legal_opt',    lbl:'Применить законные вычеты (роялти, скидки)',              eff:{profit:Math.round(v*.015),delay:1,rep:3},  expl:'Небольшая экономия через законную оптимизацию. Риск запроса документов.'},
      ],
    },
    {
      id:'doc_package', block:3, blockName:'Таможня',
      title:'Этап 13 — Документный пакет',
      role:'customs', joint:true, jointWith:'logistician',
      jointDesc:'Таможенный брокер формирует пакет — Логист предоставляет транспортные данные (вес, маршрут).',
      desc:'Подготовьте финальный документный пакет: инвойс, контракт, CMR/коносамент, сертификаты, упаковочный лист.',
      isDocStep:true,
      hint:'Все документы должны совпадать между собой. Несоответствие суммы, веса или реквизитов → запрос таможни и задержка.',
      opts:[{id:'submit',lbl:'Отправить пакет на проверку',eff:{profit:0,delay:0,rep:0},expl:''}],
    },
    // ══════ БЛОК 4: ФИНАНСЫ ══════
    {
      id:'currency_risk', block:4, blockName:'Финансовое закрытие',
      title:'Этап 14 — Управление валютным риском',
      role:'financier', joint:false,
      desc:`Сделка в ${cur}. Между подписанием и оплатой пройдёт ${Math.round(sc.deadline*0.7)} дней. Как хеджировать валютный риск?`,
      hint:'Форвард фиксирует курс, но стоит денег. Опцион — дороже, но гибче. Без хеджирования — полный риск.',
      opts:[
        {id:'forward',  lbl:'Валютный форвард (фиксация курса, '+f(Math.round(v*.005))+')',  eff:{profit:-Math.round(v*.005),delay:0,rep:5}, expl:'Курс зафиксирован. Нет неопределённости по рублёвой выручке.', good:true},
        {id:'option',   lbl:'Валютный опцион (страховка от падения, '+f(Math.round(v*.012))+')',eff:{profit:-Math.round(v*.012),delay:0,rep:7},expl:'Защита от падения с возможностью заработать на росте курса.'},
        {id:'no_hedge', lbl:'Не хеджировать — принять риск',                               eff:{profit:0,delay:0,rep:-3},                  expl:'Полный валютный риск. Курс вырастет — в плюсе; упадёт — в минусе.'},
      ],
    },
    {
      id:'payment_control', block:4, blockName:'Финансовое закрытие',
      title:'Этап 15 — Контроль оплаты',
      role:'financier', joint:true, jointWith:'exporter',
      jointDesc:'Финансист контролирует поступление — Экспортёр взаимодействует с покупателем.',
      desc:'Пришёл срок оплаты. Покупатель просит отсрочку ещё на 10 дней, ссылаясь на технические проблемы.',
      hint:'Компромисс сохраняет отношения. Требование немедленной оплаты — риск конфликта. Полное согласие — кассовый разрыв.',
      opts:[
        {id:'agree_full',   lbl:'Согласиться на 10 дней без условий',             eff:{profit:-500,delay:0,rep:8},   expl:'Покупатель благодарен. Репутация растёт, но кассовый разрыв усилился.'},
        {id:'agree_cond',   lbl:'5 дней с пеней 0.1%/день (+'+f(Math.round(v*.005))+')', eff:{profit:Math.round(v*.005),delay:0,rep:3}, expl:'Компромисс с компенсацией. Покупатель принял.', good:true},
        {id:'demand_pay',   lbl:'Потребовать немедленной оплаты + пеня',          eff:{profit:Math.round(v*.01),delay:2,rep:-8},  expl:'Юридически правы, но покупатель недоволен. Конфликт и задержка.'},
      ],
    },
    // ══════ БЛОК 5: ЗАВЕРШЕНИЕ ══════
    {
      id:'delivery_issue', block:5, blockName:'Завершение',
      title:'Этап 16 — Проблема при доставке',
      role:'logistician', joint:true, jointWith:'exporter',
      jointDesc:'Логист управляет ситуацией — Экспортёр информирует покупателя.',
      desc:`Перевозчик сообщает о задержке ${rnd(2,4)} дней из-за ${pick(['дорожных работ','непогоды','технической неисправности'])}. Дедлайн покупателя под угрозой.`,
      hint:'Прозрачность сохраняет отношения. Поиск резервного перевозчика — дороже, но сохраняет срок. Молчание — худший вариант.',
      opts:[
        {id:'notify_fix',  lbl:'Немедленно уведомить покупателя + найти резервного перевозчика ('+f(800)+'допрасходы)', eff:{profit:-800,delay:1,rep:10},   expl:'Прозрачность и оперативность. Покупатель ценит. Небольшие допрасходы.', good:true},
        {id:'notify_only', lbl:'Уведомить покупателя, согласовать новый срок',                                           eff:{profit:0,delay:2,rep:3},        expl:'Покупатель принял. Отношения сохранены, небольшая задержка.'},
        {id:'silence',     lbl:'Ничего не предпринимать — может успеем',                                                 eff:{profit:0,delay:3,rep:-15},      expl:'Покупатель сам обнаружил задержку. Доверие подорвано. −15 к репутации.'},
      ],
    },
    {
      id:'acceptance', block:5, blockName:'Завершение',
      title:'Этап 17 — Приёмка товара',
      role:'exporter', joint:true, jointWith:'customs',
      jointDesc:'Экспортёр управляет претензией — Таможенный брокер проверяет документы.',
      desc:`Покупатель подписал акт приёмки, но через 3 дня заявил о ${rnd(2,4)}% дефекте (${f(Math.round(v*.03))}). Требует возмещения.`,
      hint:'Быстрое урегулирование сохраняет клиента. Документы определяют вашу юридическую позицию.',
      opts:[
        {id:'full_replace', lbl:`Полное возмещение ${f(Math.round(v*.03))} + доставка замены`,   eff:{profit:-Math.round(v*.03)-800,delay:3,rep:15},  expl:'Покупатель в восторге. Долгосрочные отношения обеспечены. Дорого.'},
        {id:'credit_note',  lbl:'Кредит-нота на следующую поставку',                             eff:{profit:0,delay:0,rep:8},                        expl:'Нестандартное решение: покупатель принял кредит-ноту. Расходов нет сейчас.', good:true},
        {id:'partial',      lbl:`Компенсация 50%: ${f(Math.round(v*.015))}`,                     eff:{profit:-Math.round(v*.015),delay:1,rep:5},       expl:'Компромисс. Умеренные потери, отношения сохранены.'},
        {id:'reject',       lbl:'Отказать — акт приёмки подписан',                               eff:{profit:0,delay:0,rep:-20},                      expl:'Юридически корректно, но покупатель уходит к конкурентам. −20 к репутации.'},
      ],
    },
    {
      id:'post_deal', block:5, blockName:'Завершение',
      title:'Этап 18 — Анализ сделки и стратегия',
      role:'exporter', joint:true, jointWith:'financier',
      jointDesc:'Экспортёр определяет стратегию — Финансист оценивает рентабельность.',
      desc:'Сделка завершена. Покупатель предлагает рамочный контракт на 3 года. Обсудите с Финансистом.',
      hint:'Долгосрочный контракт снижает риски, но фиксирует цену. Разовые сделки гибче, но нестабильны.',
      opts:[
        {id:'long_term',  lbl:'Заключить рамочный контракт на 3 года (−3% к цене)',       eff:{profit:-Math.round(v*.03),delay:0,rep:20},  expl:'Стабильный канал сбыта на 3 года. Небольшая скидка — разумная инвестиция.', good:true},
        {id:'yearly',     lbl:'Контракт на 1 год с опционом продления',                   eff:{profit:0,delay:0,rep:12},                   expl:'Гибкость: можно пересмотреть условия через год.'},
        {id:'spot',       lbl:'Разовые сделки — без долгосрочных обязательств',           eff:{profit:Math.round(v*.02),delay:0,rep:3},    expl:'Максимальная гибкость по цене. Нет гарантированных заказов.'},
      ],
    },
  ];
}

function getEventForPhase(blockNum, triggered){
  const eligible=EVENTS.filter(e=>
    Math.random()<e.prob &&
    !triggered.includes(e.id) &&
    (e.phase===blockNum||e.phase===0)
  );
  if(!eligible.length)return null;
  return{...pick(eligible)};
}

function calcResult(sc){
  const rev=sc.cv, tp=rev+(sc.profit||0);
  const mg=((tp/rev)*100).toFixed(1);
  let g='F',gl='Провал';
  if(tp>=rev*.97){g='A';gl='Отлично';}
  else if(tp>=rev*.93){g='B';gl='Хорошо';}
  else if(tp>=rev*.88){g='C';gl='Удовлетворительно';}
  else if(tp>=rev*.82){g='D';gl='Ниже нормы';}
  return{revenue:rev,totalProfit:tp,margin:mg,grade:g,gradeLabel:gl,delay:sc.delay||0,rep:sc.rep||100};
}

function validateInvoice(d){
  const e=[];
  if(!d.invoiceNumber||!/^INV-\d{4}-\d+$/.test(d.invoiceNumber))e.push('Номер инвойса: формат INV-YYYY-NNNN');
  if(!d.buyerName||d.buyerName.trim().length<3)e.push('Наименование покупателя — обязательно');
  const amt=parseFloat(d.amount);
  if(isNaN(amt)||amt<=0)e.push('Укажите корректную сумму');
  if(!d.currency||!['EUR','USD','RUB'].includes(d.currency))e.push('Валюта: EUR, USD или RUB');
  if(!d.hsCode||!/^\d{4}\.\d{2}\.\d+$/.test(d.hsCode))e.push('Код ТН ВЭД: формат XXXX.XX.X');
  if(!d.incoterms)e.push('Укажите Incoterms');
  if(!d.deliveryDate)e.push('Укажите дату поставки');
  return e;
}
function validateContract(d){
  const e=[];
  if(!d.contractNumber||d.contractNumber.trim().length<3)e.push('Номер контракта — обязателен');
  if(!d.sellerName||d.sellerName.trim().length<3)e.push('Наименование продавца — обязательно');
  if(!d.buyerName||d.buyerName.trim().length<3)e.push('Наименование покупателя — обязательно');
  if(!d.subject||d.subject.trim().length<10)e.push('Предмет контракта: минимум 10 символов');
  if(!d.paymentTerms)e.push('Условия оплаты — обязательны');
  if(!d.deliveryTerms)e.push('Условия поставки — обязательны');
  if(!d.arbitration)e.push('Арбитражная оговорка — обязательна');
  return e;
}

module.exports={ROLES,ROLE_ORDER,generateScenario,buildPhases,getEventForPhase,calcResult,validateInvoice,validateContract};
