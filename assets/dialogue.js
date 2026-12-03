(() => {
  'use strict';

  // The market directory is supplied by the Group. It describes offices, not bookable inventory.
  const offices = [
    ['KR', '韩国', 'South Korea', /韩国|南韩|首尔|\b(?:south korea|korea|seoul)\b/],
    ['JP', '日本', 'Japan', /日本|东京|大阪|\b(?:japan|japanese|tokyo|osaka)\b/],
    ['SG', '新加坡', 'Singapore', /新加坡|狮城|\bsingapore\b/],
    ['TH', '泰国', 'Thailand', /泰国|曼谷|\b(?:thailand|bangkok)\b/],
    ['VN', '越南', 'Vietnam', /越南|河内|胡志明|\b(?:viet ?nam|hanoi|ho chi minh)\b/],
    ['MY', '马来西亚', 'Malaysia', /马来西亚|吉隆坡|大马|\b(?:malaysia|kuala lumpur)\b/],
    ['ID', '印度尼西亚', 'Indonesia', /印度尼西亚|印尼|雅加达|\b(?:indonesia|jakarta)\b/],
    ['IN', '印度', 'India', /印度(?!尼西亚)|孟买|新德里|\b(?:india|mumbai|new delhi)\b/],
    ['AE', '阿联酋（迪拜）', 'the UAE (Dubai)', /阿联酋|阿拉伯联合酋长国|迪拜|杜拜|\b(?:united arab emirates|u\.?a\.?e|dubai)\b/],
    ['BR', '巴西', 'Brazil', /巴西|圣保罗|\b(?:brazil|s[aã]o paulo)\b/],
    ['AU', '澳大利亚', 'Australia', /澳大利亚|澳洲|悉尼|雪梨|墨尔本|\b(?:australia|sydney|melbourne)\b/],
    ['CA', '加拿大', 'Canada', /加拿大|多伦多|温哥华|\b(?:canada|toronto|vancouver)\b/],
    ['DE', '德国', 'Germany', /德国|德意志|柏林|法兰克福|\b(?:germany|german|berlin|frankfurt)\b/],
    ['GB', '英国', 'the UK', /英国|英格兰|伦敦|\b(?:united kingdom|great britain|britain|british|england|london|u\.?k)\b/],
    ['FR', '法国', 'France', /法国|巴黎|\b(?:france|french|paris)\b/],
  ];
  const officeById = new Map(offices.map(row => [row[0], row]));
  const allIds = offices.map(row => row[0]);
  const southeastOffices = ['SG','TH','VN','MY','ID'];
  const southeast = /东南亚|东盟|\b(?:south[\s‐‑–-]*east(?:ern)?\s+asia(?:n)?|s\.?e\.?\s+asia(?:n)?|s\.?e\.?a|asean)\b/;
  const groups = [
    [/欧洲|\beurop(?:e|ean)\b/, ['DE','GB','FR']],
    [southeast, southeastOffices],
    [/东亚|\beast asia\b/, ['KR','JP']],
    [/(?:^|[^南东])亚洲|\basian?\b/, ['KR','JP','SG','TH','VN','MY','ID','IN','AE']],
    [/中东|\bmiddle east\b/, ['AE']],
    [/北美|\bnorth america\b/, ['CA']],
    [/南美|拉美|\b(?:south america|latin america)\b/, ['BR']],
    [/大洋洲|\boceania\b/, ['AU']],
  ];
  const abbreviations = {德:'DE',英:'GB',法:'FR',日:'JP',韩:'KR'};
  const unsupported = [
    [/美国|纽约|芝加哥|\b(?:united states|usa|the us|us market|new york)\b/, '美国', 'the United States'],
    [/意大利|义大利|\bitaly\b/, '意大利', 'Italy'],
    [/西班牙|\bspain\b/, '西班牙', 'Spain'],
    [/荷兰|\bnetherlands\b/, '荷兰', 'the Netherlands'],
    [/墨西哥|\bmexico\b/, '墨西哥', 'Mexico'],
    [/瑞士|\bswitzerland\b/, '瑞士', 'Switzerland'],
  ];
  const traditional = {
    響:'响', 進:'进', 軍:'军', 擴:'扩', 張:'张', 見:'见',
    韓:'韩', 國:'国', 東:'东', 歐:'欧', 亞:'亚', 臺:'台', 馬:'马', 爾:'尔', 蘭:'兰', 來:'来', 聯:'联',
    長:'长', 溫:'温', 達:'达', 倫:'伦', 華:'华', 紐:'纽', 澤:'泽', 聖:'圣', 羅:'罗', 與:'与', 個:'个',
    總:'总', 場:'场', 啟:'启', 動:'动', 開:'开', 產:'产', 發:'发', 佈:'布', 區:'区', 選:'选', 擇:'择',
    請:'请', 幫:'帮', 們:'们', 這:'这', 裡:'里', 換:'换', 為:'为', 僅:'仅', 還:'还', 創:'创', 廣:'广',
    銷:'销', 規:'规', 劃:'划', 戲:'戏', 畫:'画', 覺:'觉', 術:'术', 報:'报', 價:'价', 資:'资', 費:'费',
    預:'预', 幣:'币', 庫:'库', 詢:'询', 繫:'系', 絡:'络', 團:'团', 隊:'队', 郵:'邮', 電:'电', 號:'号',
    稱:'称', 優:'优', 幾:'几', 標:'标', 麼:'么', 種:'种', 營:'营', 體:'体', 傳:'传', 眾:'众', 視:'视',
    銀:'银', 業:'业', 務:'务', 條:'条', 數:'数', 內:'内', 間:'间', 認:'认', 識:'识', 歷:'历', 鈦:'钛',
    鎂:'镁', 時:'时', 態:'态', 購:'购', 權:'权', 關:'关', 係:'系', 問:'问', 題:'题', 據:'据', 適:'适',
    應:'应', 異:'异', 後:'后', 續:'续', 給:'给', 幹:'干', 導:'导', 現:'现', 獨:'独', 準:'准', 評:'评',
    測:'测', 試:'试', 刪:'删', 減:'减', 歸:'归', 線:'线', 財:'财', 績:'绩', 聞:'闻', 職:'职', 親:'亲',
    較:'较', 複:'复', 於:'于', 會:'会', 設:'设', 簽:'签', 約:'约', 灣:'湾', 點:'点', 確:'确', 實:'实',
    獲:'获', 義:'义', 從:'从', 對:'对', 餘:'余', 熱:'热', 謝:'谢', 錢:'钱', 簡:'简', 單:'单', 頁:'页',
    滬:'沪', 僑:'侨', 尋:'寻', 飲:'饮', 譯:'译', 輸:'输', 計:'计', 戰:'战', 辦:'办', 際:'际', 員:'员',
    載:'载', 響:'响', 嗎:'吗', 樣:'样', 學:'学', 層:'层', 棟:'栋', 夠:'够', 寫:'写', 該:'该', 備:'备',
    劑:'剂', 讓:'让', 經:'经', 陣:'阵', 則:'则', 腦:'脑',
  };
  function normal(text) {
    return Array.from(String(text || '').normalize('NFKC').toLowerCase(), ch => traditional[ch] || ch).join('');
  }
  function unique(items) { return [...new Set(items)]; }
  function directMarkets(text) {
    const found = [];
    for (const [id,,, pattern] of offices) {
      const match = pattern.exec(text);
      if (match) found.push([match.index, id]);
    }
    for (const sequence of text.matchAll(/(?:[德英法][、，,和与及\s]*){1,2}[德英法]|日[、，,和与及\s]*韩|韩[、，,和与及\s]*日/g)) {
      Array.from(sequence[0]).forEach((ch,i) => {if(abbreviations[ch]) found.push([sequence.index+i, abbreviations[ch]]);});
    }
    found.sort((a,b) => a[0]-b[0]);
    return unique(found.map(row => row[1]));
  }
  function namedMarkets(text) {
    const named = directMarkets(text);
    if (/^(?:all (?:15|fifteen)|全部\s*(?:15|十五)\s*个?)[.!?。？！\s]*$|(?:全部|所有|全部的)\s*(?:15|十五)?\s*(?:个)?(?:海外)?(?:国家|市场|分公司)|(?:15|十五)\s*个?(?:海外)?(?:国家|市场|分公司)|\ball (?:fifteen |15 )?(?:overseas )?(?:countries|markets|offices)\b|\b(?:fifteen|15) (?:overseas )?(?:countries|markets|offices)\b/.test(text)) return allIds.slice();
    // "Germany and France in Europe" narrows a region; "Europe plus Singapore" expands it.
    const regional=[];
    for (const [pattern, ids] of groups) {
      const match=pattern.exec(text);
      if(!match) continue;
      if(regional.some(item=>match.index>=item.start && match.index+match[0].length<=item.end)) continue;
      regional.push({start:match.index,end:match.index+match[0].length,ids});
    }
    if(!regional.length) return named;
    if(!named.length) return unique(regional.flatMap(group=>group.ids));
    const additions=regional.filter(group=>
      named.some(id=>!group.ids.includes(id)) ||
      /(?:加上|再加|以及|和|与|及|\b(?:and|plus|alongside)\b|[+&])\s*$/.test(text.slice(0,group.start)) ||
      /^\s*(?:加上|再加|以及|和|与|及|(?:and|plus|alongside)\b|[+&])/.test(text.slice(group.end))
    );
    return unique([...named,...additions.flatMap(group=>group.ids)]);
  }
  function resolveMarkets(text, history) {
    const before = unique((Array.isArray(history) ? history : []).flatMap(value => {
      const key = typeof value === 'string' ? value : '';
      return officeById.has(key.toUpperCase()) ? [key.toUpperCase()] : directMarkets(normal(key));
    }));
    const named = namedMarkets(text);
    const replacements = [
      /(?:把|将)?(.+?)(?:换成|替换为|改成|改为|换为)(.+)/,
      /\b(?:replace|swap|switch)\s+(.+?)\s+(?:with|for|to)\s+(.+)/,
    ];
    let reverse = false;
    let change = replacements.map(pattern => pattern.exec(text)).find(Boolean);
    if (!change) {change = /(.+?)\s+instead of\s+(.+)/.exec(text);reverse = true;}
    if (change) {
      const removed = namedMarkets(change[reverse?2:1]);
      const added = namedMarkets(change[reverse?1:2]);
      if (added.length && removed.length) return unique([...before.filter(id => !removed.includes(id)), ...added]);
      if (added.length) return added;
    }
    const exclusion = /(?:剔除|除去|去掉|移除|删除|排除|不要|不包括|不含|除了|\bexcept\b|\bexcluding\b|\bremove\b|\bwithout\b|\bomit\b|\bdrop\b)(.+)/.exec(text);
    if (exclusion) {
      const trailingAddition=exclusion[1].split(/(?:再加|加上|再加入|另加|\band add\b|\bplus\b)/);
      const cut=namedMarkets(trailingAddition[0]);
      const beforeRemoval=text.slice(0,exclusion.index);
      const preceding=namedMarkets(beforeRemoval);
      const addingFirst=/(?:再加|加上|增加|加入|\badd\b|\balso\b)/.test(beforeRemoval);
      const base=addingFirst?unique([...before,...preceding]):preceding.length?preceding:before;
      return unique([...base.filter(id=>!cut.includes(id)),...namedMarkets(trailingAddition.slice(1).join(' '))]);
    }
    if (!named.length) return before;
    if (/(?:再加|加上|增加|加入|也加|也包括|再纳入|再考虑|另外|追加|\b(?:add|also|include as well|alongside|in addition)\b)/.test(text)) return unique([...before,...named]);
    return named;
  }
  const evidence = {
    ir: ['投资者关系', 'Investor relations', 'https://www.focusmedia.cn/investorinfo/index'],
    reports: ['定期报告', 'Financial reports', 'https://www.focusmedia.cn/investorinfo/financial'],
    about: ['集团介绍', 'Company profile', 'https://www.focusmedia.cn/about'],
    tv: ['电梯电视', 'Elevator screens', 'https://www.focusmedia.cn/business/'],
    cinema: ['影院媒体', 'Cinema media', 'https://www.focusmedia.cn/screen/'],
    ai: ['集团 AI 应用披露', 'AI applications at Focus Media', 'https://www.focusmedia.cn/detail/1559/'],
    measurement: ['集团效果衡量披露', 'Measurement disclosure', 'https://www.focusmedia.cn/detail/1560/'],
    ad: ['分众智投', 'Focus Media’s programmatic platform', 'https://www.focusmedia.cn/aiad/'],
    note: ['投资者关系活动记录 · AI 与 GEO', 'Investor briefing on AI and GEO (PDF)', 'https://static.cninfo.com.cn/finalpage/2026-08-19/1225483151.PDF#page=5'],
    holding: ['2026 年半年度报告 · 第 149 页', '2026 interim report, p. 149 (PDF)', 'https://disc.static.szse.cn/disc/disk03/finalpage/2026-08-19/3cb7d235-3a06-4c58-a180-3e1f3a9364c6.PDF#page=149'],
    taimei: ['钛镁 GEO 官网', 'Taimei GEO', 'https://taimeiai.com/'],
    contact: ['集团官方联系入口', 'Official group contact page', 'https://www.focusmedia.cn/contactus/'],
    international: ['分众国际官网', 'Focus Media international', 'https://www.focusmedia.global/'],
  };
  const intents = {
    quote: /多少钱|价格|报价|刊例|折扣|库存|档期|空位|预约|保证.*(?:销量|回报|效果)|\b(?:rate cards?|rates?|pricing|quotation|quote|price|cost|budget estimate|availability|inventory|book a screen|guaranteed roi)\b/,
    contact: /联系|联络|对接|当地团队|各国团队|转给|找谁|邮箱|电话|预约咨询|商务咨询|合作咨询|找.*负责人|\b(?:contacts?|connect me|connect us|local teams?|reach out|reach (?:the|your) (?:team|office|representative)s?|talk to|speak (?:to|with)|email|phone|enquir(?:y|ies)|inquir(?:y|ies))\b/,
    geo: /钛镁|泰美|\b(?:geo|taimei|generative engine optimi[sz]ation|generative search)\b|生成式(?:引擎|搜索)|ai\s*(?:搜索|问答|推荐)|\bai (?:search|answers|recommendations)\b/,
    creative: /创意|文案|翻译|本地化|当地表达|主视觉|素材|同一版|一套.*(?:画面|内容)|怎么改|如何改|怎么调整|文化差异|\b(?:creative|creatives|adapt|adapting|adaptation|locali[sz]e|locali[sz]ation|translat\w*|copywriting|messaging|same ad|same campaign assets?)\b/,
    ai: /人工智能|众小智|\bz(?:hong)?xiaozhi\b|\bai\b|分众智投|程序化|智能投放|智能体|\b(?:artificial intelligence|programmatic|campaign optimi[sz]ation)\b/,
    metrics: /效果评估|衡量|归因|复盘|效果分析|评估效果|监测效果|\b(?:attribution|measure\w*|evaluat\w*|campaign performance)\b/,
    brandGrowth: /引爆|打响|打入|打开市场|打开知名度|出海|破圈|破局|抢占|打出声量|打造品牌|做品牌|推广|扩大影响|做大品牌|被看见|提升(?:品牌)?(?:知名度|影响力|声量)|建立品牌认知|拓展|打开.+市场|进入|打动|引起关注|\b(?:break\s*(?:through|into|out)|ignite|take off|make waves|go big|gain visibility|build (?:our |a |brand )?(?:brand|awareness|presence)|raise (?:brand )?awareness|stand out|make (?:a |an? )?(?:splash|impact)|grow|enter|gain traction|build buzz|scale|win over|promot(?:e|ing)|reach|market entry|make .+ (?:known|seen))\b/,
    launch: /首发|发布|新品|上市推广|品牌战役|营销计划|投放方案|跨市场|广告投放|投放广告|全球投放|传播计划|进军.+市场|进入.+市场|\b(?:launch|launching|rollout|roll.out|release campaign|media plan|plan (?:a |our |an? international )?campaign|run (?:a |an? international )?campaign|advertise in|campaign plan|cross.market campaign)\b/,
    finance: /投资者|财报|财务|股票|证券|股价|财报|股东|定期报告|业绩|市值|营收|\b(?:investor|investors|financial|stock|ticker|share price|market cap|earnings|revenue|annual report)\b/,
    office: /海外|全球|国际|办公室|办事处|分公司|国家|市场|布局|总部|\b(?:offices?|countr(?:y|ies)|markets?|global|international|headquarters?|overseas|where are you based)\b/,
    coverage: /覆盖|多少城市|多少个城市|点位数量|\b(?:coverage|reach in cities|how many cities|media footprint|network size)\b/,
    media: /媒体产品|产品与服务|有哪些.*(?:产品|业务|媒体)|电梯|楼宇|海报|影院|银幕|电影院|媒体形式|\b(?:products?|services|media formats?|cinema|elevator|lift screens?|posters?|ooh|out.of.home)\b/,
    about: /介绍.*分众|分众.*(?:介绍|成立|创立|是谁|做什么|发展历程)|关于分众|公司介绍|你们是谁|哪年|哪一年|创始人|江南春|哪一年|成立|\b(?:who (?:is|are|founded)|about focus|what (?:is|does) focus media|company profile|found(?:ed|er|ing)|history)\b/,
  };
  const transitions = /再加|加上|增加|加入|也加|另外|追加|换成|改为|改成|换为|替换|只看|仅看|去掉|移除|删除|排除|不要|除去|除了|\b(?:add|also|instead of|replace|swap|switch|only|just|excluding|except|remove|drop)\b/;
  function reply(input, options={}) {
    const en = /^en(?:-|$)/i.test(options.lang || '');
    const choose = (zh,english) => en ? english : zh;
    const text = normal(input).trim().slice(0,3000);
    const previous = options.context && typeof options.context==='object' ? options.context : {};
    const explicit = namedMarkets(text);
    const missed=unsupported.filter(([pattern,,english])=>pattern.test(text)||(english==='the United States'&&/\bUS\b/.test(String(input))));
    const markets = resolveMarkets(text, missed.length && !explicit.length ? [] : previous.markets);
    const allSoutheast = markets.length===southeastOffices.length && southeastOffices.every(id=>markets.includes(id));
    const regionalBrandGoal = southeast.test(text) && intents.brandGrowth.test(text);
    const marketNames = markets.map(id => officeById.get(id)[en?2:1]);
    const list = en ? new Intl.ListFormat('en',{style:'long',type:'conjunction'}).format(marketNames) : marketNames.join('、');
    const targeted = list || choose('目标市场','the target markets');
    const sections=[],links=[],suggestions=[];
    let lead='', topic='unknown';
    const sec=(zhTitle,enTitle,zhText,enText) => sections.push({title:choose(zhTitle,enTitle),text:choose(zhText,enText)});
    const link=(key) => {
      const row=evidence[key];links.push({label:row[en?1:0],href:row[2]});
    };
    const local=(slug,zhLabel,enLabel) => links.push({label:choose(zhLabel,enLabel),href:(en?'/ask-focusmedia/en/':'/ask-focusmedia/')+slug+'/'});
    const suggest=(...pairs)=>pairs.forEach(([zh,english])=>suggestions.push(choose(zh,english)));
    const nextCreative=['这些市场的创意应该怎样调整？','How should we adapt the creative for these markets?'];
    const nextContact=['怎样联系这些市场的团队？','How do we contact the teams in those markets?'];
    const nextAI=['分众怎样用 AI 辅助营销？','How does Focus Media use AI in marketing?'];
    const nextMarkets=['列出集团的全部 15 个海外市场','List all 15 overseas markets'];
    const keepCampaign=['launch','creative','contact','quote','metrics'].includes(previous.topic);
    const officeOnly = /(?:哪些|多少|哪里|哪几个|分公司|办公室)|\b(?:which|list|how many|office|have a presence|operate in)\b/.test(text);
    let remaining=text;
    for (const [,,, pattern] of offices) remaining=remaining.replace(pattern,' ');
    for (const [pattern] of groups) remaining=remaining.replace(pattern,' ');
    remaining=remaining.replace(/[德英法]{2,3}|日韩|韩日|all (?:15|fifteen)|全部(?:15|十五)个?/g,' ');
    const onlyNames=explicit.length>0 && !remaining.replace(/(?:\b(?:what about|how about|and|the|or|also|only|instead|just|what if|those|these|countries|markets|in|alongside|plus)\b|如果是|改看|只看|只要|仅看|再看看|看看|先看|start with|的话|市场|国家|地区|三国|呢|和|与|及|或|那|这)|[?？!！、，,。./+&\s]/g,'');
    const generalOffice=/^(?:all (?:15|fifteen))[.!?\s]*$|全部|所有|哪些国家|哪些市场|哪些海外|多少个|哪些分公司|哪些地区|分布在哪|\b(?:all (?:the |15 |fifteen )?|which |how many )(?:overseas )?(?:offices|markets|countries)|where are (?:your|the) offices/.test(text);
    const aiWork = intents.ai.test(text) && (intents.creative.test(text) || /技术|能力|应用|流程|怎么用|如何用|uses?\b|workflow|capabilit|technology/.test(text));
    let requested = 'unknown';
    if (/^(?:你好|您好|嗨|哈喽|hello|hi|hey)[呀啊!！,.，。\s]*$/.test(text)) requested='hello';
    else if (/天气|气温|电影排片|电影票|食谱|旅游攻略|今日汇率|机票|\b(?:weather|temperature|recipes?|flight tickets?|movie showtimes|exchange rate|tourist attractions?)\b/.test(text)) requested='unknown';
    else if (intents.contact.test(text) && intents.finance.test(text)) requested='ir-contact';
    else if (intents.contact.test(text)) requested='contact';
    else if (intents.quote.test(text)) requested='quote';
    else if (intents.finance.test(text)) requested='finance';
    else if (intents.geo.test(text)) requested='geo';
    else if (intents.metrics.test(text)) requested='metrics';
    else if (regionalBrandGoal && !intents.creative.test(text) && !intents.coverage.test(text) && !officeOnly) requested='launch';
    else if (intents.launch.test(text) && (!intents.creative.test(text) || !keepCampaign && !/创意|creative|本地化|locali[sz]/.test(text))) requested='launch';
    else if (aiWork) requested='ai';
    else if (intents.creative.test(text)) requested='creative';
    else if (intents.ai.test(text)) requested='ai';
    else if (intents.coverage.test(text)) requested='coverage';
    else if (intents.media.test(text)) requested='media';
    else if ((keepCampaign && (transitions.test(text)||onlyNames)) && !officeOnly && !generalOffice) requested=previous.topic;
    else if (intents.office.test(text)||onlyNames||missed.length||generalOffice) requested='office';
    else if (intents.about.test(text)) requested='about';
    else if (/^(?:谢谢|多谢|thanks|thank you)[!！,.，。\s]*$/.test(text)) requested='thanks';
    topic=requested;
    if(requested==='hello'||requested==='thanks'){
      lead=requested==='hello'?choose('你好，我可以带你了解分众的媒体网络、AI 业务和海外市场。想从哪里开始？','Hello. I can help you explore Focus Media’s network, AI capabilities and overseas markets. What would you like to know?'):choose('不客气。你也可以接着问刚才讨论的市场或业务。','You’re welcome. You can keep exploring the markets or capabilities we discussed.');
      suggest(['分众传媒是一家怎样的公司？','What does Focus Media do?'],nextAI,nextMarkets);
    }else if(requested==='launch' && allSoutheast){
      lead=choose('建议先确定一种希望消费者记住的品牌价值，再和东南亚各市场团队一起决定：哪些信息保持一致，哪些表达需要在当地改写。','Start with one brand promise people should remember. Agree with each Southeast Asian team on which brand cues stay consistent and which parts of the story need a local version.');
      sec('集团在东南亚的团队','Focus Media’s Southeast Asian offices','集团确认在'+list+'设有分公司。具体城市、媒体形式和可用档期由当地团队按项目核实。','The Group confirms offices in '+list+'. Local teams can verify the cities, media formats and dates available for a particular campaign.');
      sec('建议：先定主张，再做当地版本','Planning suggestion: build the local versions','由区域品牌团队确定受众、品牌主张和识别元素。各地团队校验语言、使用场景与产品宣称，再按实际媒体的观看距离、时长和声音条件调整素材。','Let the regional brand team define the audience, proposition and identifying brand elements. Each local team can review language, use cases and product claims, then adapt assets for the confirmed viewing distance, duration and sound conditions.');
      sec('建议：用同一目标复盘','Planning suggestion: agree on a common measure','根据品牌目标和当地上市时间，选择同步启动或分批投放。投放前约定每个市场的基线、观察期和认知指标，再分别复盘，用结果调整下一轮。','Decide with the market teams whether to launch together or in waves, based on the brand objective and local timing. Agree on a baseline, review window and awareness measure for each market, then use the results to decide the next phase.');
      local('network','查看全球分公司与媒体覆盖','See offices and media coverage');link('international');
      suggest(['五国创意怎样本地化？','How should we localise creative for the five markets?'],['怎样联系这五国的团队？','How can I contact the five market teams?']);
    }else if(requested==='launch'){
      lead=choose('可以先为'+targeted+'设定一个共同的首发目标，再把媒体选择和创意适配分别落实到当地。','For a launch in '+targeted+', start with a shared objective, then plan the media and creative market by market.');
      sec('集团能力','Group capabilities','分众运营楼宇电梯和影院媒体，并披露了以 AI 辅助广告策略、创意生成、投放优化与分析的工作流程。具体市场可用的媒体组合需要当地团队确认。','Focus Media operates elevator and cinema media and has disclosed AI-assisted strategy, creative development, optimisation and analytics. The local team can confirm which formats are available in each market.');
      sec('示例方案','Illustrative launch plan','先约定目标人群、上市日期与希望受众记住的一句话。给每个市场留出城市、语言、媒介规格和素材审核四项，再以同一口径比较认知变化。','Agree on the audience, launch date and one message people should remember. For each market, document the cities, languages, format specifications and approvals, then compare changes in awareness using consistent measures.');
      if(!markets.length && !missed.length)sec('优先确认','First decision','先确定优先国家或城市，就可以继续讨论当地版本与团队。','Which countries or cities are the launch priorities? That sets up a more specific conversation about versions and local teams.');
      link('ai');local('network','全球网络','Global network');
      if(!markets.length && !missed.length)suggest(['先看德国、英国和法国','Start with Germany, the UK and France']);
      suggest(nextCreative,nextContact);
    }else if(requested==='creative'){
      lead=choose('针对'+targeted+'，可以保留同一个品牌承诺，再分别调整语言、画面和播出版本。','For '+targeted+', keep the brand promise consistent while adapting the language, imagery and format for each audience.');
      sec('示例创意方法','Illustrative creative approach','先写一句不依赖双关语的核心信息，并固定品牌识别元素。每个市场由本地团队校对措辞、文化语境与产品宣称，分别做短句版和有声版，再按实际点位规格测试。','Write one clear proposition and keep the brand identifiers consistent. Ask local reviewers to check wording, cultural references and product claims. Prepare concise on-screen and audio versions, then test them against confirmed placement specifications.');
      sec('分众公开披露','What Focus Media has disclosed','集团披露 AI 可用于策略和创意生成，并支持优化与分析。上面的版本设计是讨论示例，最终语言与投放条件由项目团队核实。','The Group reports using AI for strategy, creative generation, optimisation and analysis. The adaptation above is a planning example. The project team confirms the final languages and media conditions.');
      link('ai');suggest(nextContact,['怎样衡量这次传播的效果？','How could we measure this campaign?']);
    }else if(requested==='contact'){
      lead=choose('可以从分众集团官方联系入口提交商务咨询'+(markets.length?'，注明希望对接'+list+'的市场团队。':'，列出希望对接的国家或地区。'), 'Use the Group’s official contact page for a business enquiry'+(markets.length?' and request routing to the teams for '+list+'.':', specifying the countries or regions you need.'));
      sec('咨询内容','What to include','请写明品牌、优先城市、预计时间、投放目标和回复方式。市场团队可进一步确认当地联系人、档期、可用媒体和商务条件。','Include the brand, priority cities, timing, objective and your preferred reply channel. The team can then confirm the local point of contact, availability, formats and commercial terms.');
      local('contact','前往商务联系页','Open the contact page');link('contact');link('international');
      suggest(nextMarkets,['我该准备哪些创意材料？','Which creative assets should I prepare?']);
    }else if(requested==='quote'){
      lead=choose('这份资料未接入'+targeted+'的实时点位、档期和报价。商务团队可以按需求核实。','This prototype cannot verify live inventory, dates or prices for '+targeted+'. The business team can check an actual brief.');
      sec('询价所需信息','Information for a quote','提供城市、楼宇或影院场景、投放周期、素材形式及预算区间，方便团队确认可用资源并制作正式报价。','Provide cities, elevator or cinema settings, campaign dates, asset formats and a budget range so the team can verify available placements and prepare a quote.');
      local('contact','询问商务团队','Contact the business team');link('contact');suggest(nextContact);
    }else if(requested==='office'){
      const ids=(generalOffice && !explicit.length) || !markets.length ? allIds : markets;
      const shown=ids.map(id=>officeById.get(id)[en?2:1]);
      const names=en?new Intl.ListFormat('en').format(shown):shown.join('、');
      lead=choose('集团总部位于中国，并在 15 个海外国家设有分公司。','Focus Media is headquartered in China and has offices in 15 overseas countries.');
      sec(ids.length===15?'海外分公司名录':'相关市场',ids.length===15?'Overseas office directory':'Markets in this conversation',names+'。',names+'.');
      sec('名录口径','What this directory covers','以上为集团本次确认的海外分公司名单。城市覆盖、点位和排期属于媒体网络资料，需另行查询。','This is the Group-confirmed overseas office directory. Media coverage, individual placements and scheduling are separate questions for the relevant team.');
      local('network','集团全球网络','Global network');link('international');suggest(nextContact,['哪些城市有媒体覆盖？','What does the Group disclose about city coverage?']);
    }else if(requested==='coverage'){
      lead=choose('集团投资者关系资料披露，截至 2026 年 7 月 31 日，分众生活圈媒体网络覆盖中国内地 385 个城市，并覆盖中国香港及多个海外市场。','The Group’s investor relations disclosure lists 385 mainland Chinese cities, plus Hong Kong and several overseas markets, as of 31 July 2026.');
      sec('查询具体城市','Checking a specific city','该数字衡量媒体覆盖。若要核实某座城市的楼宇、影院或档期，请带上城市、日期和媒介类型联系商务团队。','This figure measures media coverage. To confirm buildings, cinemas or campaign dates in a particular city, send the city, dates and desired formats to the business team.');
      link('ir');local('network','全球网络与海外分公司','Global network and offices');suggest(nextContact,nextMarkets);
    }else if(requested==='geo'){
      lead=choose('钛镁 GEO 面向生成式搜索，帮助品牌检查 AI 如何呈现企业和产品信息。分众在 2026 年 5 月通过全资子公司增资取得钛镁时代 51% 股权。','Taimei GEO helps brands examine how generative search presents their company and product information. In May 2026, Focus Media acquired a 51% stake in Taimei through a capital increase by a wholly owned subsidiary.');
      sec('服务对象与做法','How the service works','可从消费者真实问题出发，梳理企业和产品知识，用可验证的公开资料校准事实，并观察 AI 回答中品牌信息的呈现。','Start with real customer questions, organise verifiable company and product knowledge, and monitor how brand information appears in AI responses.');
      sec('与集团 AI 应用的关系','How it relates to Group AI','GEO 关注消费者向 AI 查询时的品牌呈现。集团自身的 AI 工作流程涵盖广告策略、创意、投放优化与分析。','GEO focuses on the answers consumers see when asking AI about a brand. The Group’s own marketing workflows span strategy, creative production, optimisation and analysis.');
      link('holding');link('taimei');local('ai','AI 与 GEO','AI and GEO');suggest(nextAI,nextContact);
    }else if(requested==='ai'){
      lead=choose('分众已披露，AI 被用于广告策略、创意生成、广告投放优化与广告数据分析。','Focus Media has disclosed the use of AI in advertising strategy, creative generation, media optimisation and campaign analytics.');
      sec('众小智','Zhongxiaozhi','分众在 2026 年 8 月的投资者交流中介绍，营销垂类智能体“众小智”已在公司内部投入使用。','In an August 2026 investor briefing, Focus Media said its marketing-specific AI agent, Zhongxiaozhi, was being used internally.');
      sec('分众智投','Programmatic media','分众智投以 AI 和云数据支持程序化营销。GEO 则由钛镁等相关业务服务品牌在生成式搜索中的信息呈现。','The Focus Media programmatic platform uses AI and cloud data for media buying. Taimei’s GEO services address how brand information is represented in generative search.');
      link('note');link('ai');link('ad');suggest(['钛镁 GEO 具体做什么？','What does Taimei GEO do?'],nextCreative);
    }else if(requested==='metrics'){
      lead=choose('可以分别评估品牌认知和可追踪的业务行为，再确认'+targeted+'有哪些合适的数据来源。','Separate brand awareness from measurable commercial actions, then confirm which data sources are available for '+targeted+'.');
      sec('集团披露','Group disclosure','集团曾披露与天猫和抖音的数据合作，用于衡量相关平台上的曝光人群转化。不同国家和平台的适用条件需逐项确认。','The Group has described data partnerships with Tmall and Douyin to measure conversions for exposed audiences on those platforms. The applicable platforms and conditions must be checked separately for each country.');
      sec('示例评估框架','Illustrative measurement plan','上线前记录基线，约定时间窗口和品牌认知问题，再按市场复盘。','Record a baseline before launch, agree on the measurement window and awareness questions, then review results market by market.');
      link('measurement');suggest(nextContact,nextCreative);
    }else if(requested==='ir-contact'){
      lead=choose('股东、财报及信息披露问题可直接联系分众投资者关系团队。集团在投资者关系专页列出官方联系方式。','For shareholder, financial reporting or disclosure enquiries, contact Focus Media’s investor relations team using its official contact page.');
      links.push({label:choose('投资者关系联系方式','Investor relations contact'),href:'https://www.focusmedia.cn/investorinfo/contact'});
      link('reports');suggest(['如何查看定期报告？','Where can I find the financial reports?']);
    }else if(requested==='finance'){
      lead=choose('分众传媒在深圳证券交易所上市，股票代码为 002027。定期报告、临时公告与投资者交流资料由集团投资者关系栏目发布。','Focus Media is listed on the Shenzhen Stock Exchange under stock code 002027. The Group publishes financial reports, announcements and investor briefings through its investor relations section.');
      if(/股价|实时|市值|营收|利润|最新|\b(?:share price|market cap|revenue|profit|latest|today)\b/.test(text)) sec('查阅最新数字','Current figures','本地演示未连接实时报价或财务数据库，请按报告期查阅正式披露。','This local demonstration has no live market or financial data feed. Consult the published report for the relevant period.');
      link('ir');link('reports');suggest(['分众是哪一年创立的？','When was Focus Media founded?'],nextMarkets);
    }else if(requested==='media'){
      lead=choose('分众的主要媒体形态是电梯电视、电梯海报和影院银幕广告。分众智投提供基于 AI 和云数据的程序化营销服务。','Focus Media’s principal formats are elevator screens, elevator posters and cinema advertising. Its programmatic marketing platform uses AI and cloud data.');
      sec('场景选择','Choosing a setting','电梯媒体面向工作和居住楼宇的日常通行场景，影院广告面向观影场景。具体城市和项目适用的格式可向当地团队核实。','Elevator formats reach people travelling through workplaces and residential buildings. Cinema advertising reaches audiences in a moviegoing setting. Local teams can confirm the specific formats available for a project.');
      link('tv');link('cinema');link('ad');suggest(nextAI,nextContact);
    }else if(requested==='about'){
      lead=choose('分众传媒由江南春于 2003 年创立，从电梯媒体起步，现运营覆盖办公楼、住宅社区和影院的城市生活圈媒体网络。','Focus Media was founded by Jason Jiang in 2003. Starting with elevator media, it developed an urban out-of-home network across offices, residential buildings and cinemas.');
      sec('集团资料','Company profile','上市主体为分众传媒信息技术股份有限公司，深圳证券交易所股票代码为 002027。集团总部位于中国。','The listed company is Focus Media Information Technology Co., Ltd., headquartered in China and traded on the Shenzhen Stock Exchange under code 002027.');
      link('about');link('ir');suggest(['分众有哪些媒体产品？','Which media products does Focus Media offer?'],nextAI,nextMarkets);
    }else{
      lead=choose('这次本地演示的公开资料还不能直接回答这个问题。可以从集团业务、海外分公司、AI 营销或钛镁 GEO 入手。','The public material in this local demonstration does not directly answer that question. I can help with the Group, its overseas offices, AI marketing or Taimei GEO.');
      const retained=resolveMarkets('',previous.markets).map(id=>officeById.get(id)[en?2:1]);
      if(retained.length)sec('保留的市场','Markets retained',retained.join('、')+'。',new Intl.ListFormat('en').format(retained)+'.');
      link('about');link('contact');suggest(nextMarkets,nextAI,['分众有哪些媒体产品？','Which media formats does Focus Media offer?']);
    }
    if(missed.length){
      const names=missed.map(row=>row[en?2:1]).join(en?', ':'、');
      sections.unshift({title:choose('待核实的市场','Market to verify'),text:choose(names+'不在集团本次确认的 15 个海外分公司名单中。当地业务与可用资源应向集团进一步核实。',names+' is outside the Group-confirmed list of 15 overseas office countries. Please check local operations and availability directly with the Group.')});
    }
    const contextMarkets=topic==='unknown' ? resolveMarkets('',previous.markets) :
      topic==='office' && (generalOffice || (!markets.length && !missed.length)) && !explicit.length ? allIds.slice():markets;
    const context={markets:contextMarkets,topic:['unknown','thanks','hello'].includes(topic)?(previous.topic||'unknown'):topic};
    return {lead,sections,links,suggestions,context};
  }
  window.FocusDialogue={reply};
})();
