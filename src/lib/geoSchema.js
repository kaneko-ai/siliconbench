/**
 * SiliconBench の GEO / GSC 構造化データ（Organization / Dataset / BreadcrumbList / @id グラフ）共通モジュール。
 * 全ページ共通の BaseLayout から呼び出し、AI 検索・リッチリザルト向けの信頼性シグナルを統一する。
 */

export const SITE_ORIGIN = 'https://siliconbench.kanekiti1125.workers.dev';
export const ORG_ID = `${SITE_ORIGIN}/#organization`;
export const WEBSITE_ID = `${SITE_ORIGIN}/#website`;
export const DATASET_ID = `${SITE_ORIGIN}/#empirical-dataset`;
export const HARDWARE_M4_16GB_ID = `${SITE_ORIGIN}/#hardware-m4-mac-mini-16gb`;
export const MCP_SERVER_ID = `${SITE_ORIGIN}/#mcp-server`;
export const CORRECTION_POLICY_URL = `${SITE_ORIGIN}/data/correction-and-benchmark-request.json`;
export const ENTITY_KG_URL = `${SITE_ORIGIN}/data/entity-knowledge-graph.json`;
export const LLMS_TXT_URL = `${SITE_ORIGIN}/llms.txt`;
export const DEFAULT_IMAGE_URL = `${SITE_ORIGIN}/og-siliconbench.png`;

export const EMPIRICAL_BASELINE_SUMMARY = {
  ja: 'M4 Mac mini (16GB) 実測基準：Metal 上限 12.42 GiB、27B Q2_0（7.37 GiB）で 16.21 tok/s、Dirty ヒープ 236 MB（-90.1%）、150ラウンド連続推論で pmset 熱警告 0 件。未計測モデル・未計測世代（24GB/32GB/M6/他チップ・外部単価）は公開仕様ベースの参考推定値として区別公開。',
  en: 'Measured M4 Mac mini (16GB) baseline: 12.42 GiB Metal limit, 16.21 tok/s on 27B Q2_0 (7.37 GiB), 236 MB dirty malloc heap (-90.1%), and 0 pmset thermal warnings across 150 endurance rounds. Unmeasured RAM tiers, M6 hardware, and external API/VPS list prices are explicitly labeled as reference estimates.',
};

/**
 * 全ページ共通の Organization スキーマを生成する。
 */
export const DISAMBIGUATING_DESCRIPTION =
  'Independent hardware & local LLM infrastructure benchmark site; not affiliated with the arXiv:2609.19169 academic paper.';

export function buildOrganizationSchema(lang = 'ja') {
  const isEn = lang === 'en';
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': ORG_ID,
    name: 'SiliconBench',
    url: `${SITE_ORIGIN}/`,
    logo: DEFAULT_IMAGE_URL,
    publishingPrinciples: `${SITE_ORIGIN}/about/`,
    correctionsPolicy: CORRECTION_POLICY_URL,
    disambiguatingDescription: DISAMBIGUATING_DESCRIPTION,
    description: isEn
      ? `Independent hardware & local LLM measurement lab. ${EMPIRICAL_BASELINE_SUMMARY.en}`
      : `ローカルAI・Apple Silicon・VPS基盤の独立実測メディア。${EMPIRICAL_BASELINE_SUMMARY.ja}`,
    knowsAbout: [
      'Apple Silicon Local LLM Benchmarks',
      'M4 Mac mini Unified Memory & Metal Working Set',
      'USB4 40Gbps External NVMe LLM Storage',
      'Local vs Cloud LLM API TCO Analysis',
      'Japan VPS Infrastructure & WAF Defense',
    ],
  };
}

/**
 * 一次実測ベースラインを QuantitativeValue 付き Dataset として構造化する。
 */
export function buildEmpiricalDatasetSchema(lang = 'ja') {
  const isEn = lang === 'en';
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    '@id': DATASET_ID,
    identifier: 'siliconbench-measured-v1',
    name: isEn
      ? 'SiliconBench M4 Mac mini (16GB) Local LLM Physical Benchmark Dataset'
      : 'SiliconBench M4 Mac mini (16GB) ローカルLLM実測ベンチマークデータセット',
    description: isEn ? EMPIRICAL_BASELINE_SUMMARY.en : EMPIRICAL_BASELINE_SUMMARY.ja,
    url: `${SITE_ORIGIN}${isEn ? '/en/data/' : '/data/'}`,
    license: 'https://creativecommons.org/licenses/by/4.0/',
    isAccessibleForFree: true,
    measurementTechnique:
      'Direct physical measurement on Apple M4 Mac mini 16GB (macOS 27.2.1) via Metal API, llama-server, vmmap, sysctl vm.swapusage, and pmset -g thermlog',
    about: { '@id': HARDWARE_M4_16GB_ID },
    creator: { '@type': 'Organization', '@id': ORG_ID, name: 'SiliconBench' },
    distribution: [
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/json',
        contentUrl: `${SITE_ORIGIN}/data/siliconbench-measured-v1.json`,
      },
      {
        '@type': 'DataDownload',
        encodingFormat: 'text/csv',
        contentUrl: `${SITE_ORIGIN}/data/siliconbench-measured-v1.csv`,
      },
    ],
    variableMeasured: [
      {
        '@type': 'PropertyValue',
        name: 'macOS Metal recommendedMaxWorkingSetSize (M4 Mac mini 16GB)',
        value: 12.42,
        unitText: 'GiB',
      },
      {
        '@type': 'PropertyValue',
        name: '27B Q2_0 (7.37 GiB) Decode Speed (M4 Mac mini 16GB)',
        value: 16.21,
        unitText: 'tok/s',
      },
      {
        '@type': 'PropertyValue',
        name: 'Llama.cpp / Metal Dirty Malloc Heap (optimized)',
        value: 236,
        unitText: 'MB',
      },
      {
        '@type': 'PropertyValue',
        name: '150-Round Endurance pmset Thermal Warnings (M4 16GB)',
        value: 0,
        unitText: 'count',
      },
    ],
  };
}

/**
 * ページパスに応じた BreadcrumbList を生成する。
 */
export function buildBreadcrumbSchema({ canonicalPath = '/', pageTitle = '', lang = 'ja' } = {}) {
  const isEn = lang === 'en';
  const cleanTitle = (pageTitle || '').split('｜')[0].split(' | ')[0].trim() || canonicalPath;
  const canonicalUrl = new URL(canonicalPath, SITE_ORIGIN).toString();
  const items = [
    {
      '@type': 'ListItem',
      position: 1,
      name: isEn ? 'SiliconBench Home' : 'SiliconBench トップ',
      item: `${SITE_ORIGIN}/`,
    },
  ];
  let section = null;
  if (canonicalPath.startsWith('/en/compatibility/')) {
    section = { name: 'Compatibility Matrix (EN)', item: `${SITE_ORIGIN}/en/compatibility/` };
  } else if (canonicalPath.startsWith('/compatibility/')) {
    section = { name: '互換性マトリクス', item: `${SITE_ORIGIN}/compatibility/` };
  } else if (canonicalPath.startsWith('/en/data/')) {
    section = { name: 'Measured Dataset (EN)', item: `${SITE_ORIGIN}/en/data/` };
  } else if (canonicalPath.startsWith('/data/')) {
    section = { name: '一次実測データセット', item: `${SITE_ORIGIN}/data/` };
  } else if (canonicalPath.startsWith('/en/tools/')) {
    section = { name: 'English Calculators', item: `${SITE_ORIGIN}/en/tools/apple-silicon-llm-calculator/` };
  } else if (canonicalPath.startsWith('/tools/')) {
    section = { name: '対話計算機', item: `${SITE_ORIGIN}/tools/apple-silicon-llm-calculator/` };
  } else if (canonicalPath.startsWith('/en/')) {
    section = { name: 'English Guides', item: `${SITE_ORIGIN}/en/m4-mac-mini-16gb-hybrid-llm-guide/` };
  }
  if (section && section.item !== canonicalUrl) {
    items.push({ '@type': 'ListItem', position: items.length + 1, name: section.name, item: section.item });
  }
  if (canonicalPath !== '/') {
    items.push({
      '@type': 'ListItem',
      position: items.length + 1,
      name: cleanTitle,
      item: canonicalUrl,
    });
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': `${canonicalUrl}#breadcrumb`,
    itemListElement: items,
  };
}

/**
 * 各ページが渡す JSON-LD 配列へ Organization / Dataset / BreadcrumbList / @id / image を補完する。
 * 上位20頁の LLMO/AI Overviews データ（llmoEntry）が渡された場合のみ、既存単一 FAQPage への設問統合と
 * Speakable / Table 構造化メタデータを非破壊的に付与する（未指定ページへは一切影響しない）。
 */
export function enrichJsonLdWithGeo(jsonLd = [], lang = 'ja', canonicalPath = '/', pageTitle = '', llmoEntry = null, croFaqs = [], llmoConclusion = null) {
  const canonicalUrl = new URL(canonicalPath || '/', SITE_ORIGIN).toString();
  const isEn = lang === 'en' || String(canonicalPath || '').startsWith('/en/');
  const orgRef = {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: 'SiliconBench',
    url: `${SITE_ORIGIN}/`,
  };
  const datasetRef = {
    '@type': 'Dataset',
    '@id': DATASET_ID,
    identifier: 'siliconbench-measured-v1',
    name: isEn
      ? 'SiliconBench M4 Mac mini (16GB) Local LLM Physical Benchmark Dataset'
      : 'SiliconBench M4 Mac mini (16GB) ローカルLLM実測ベンチマークデータセット',
    description: isEn
      ? 'CC-BY-4.0 empirical benchmark dataset on M4 Mac mini (16GB): 12.42 GiB Metal cap, 16.21 tok/s on 27B Q2_0, 0 thermal warnings (13 records).'
      : 'Apple M4 Mac mini (16GB) 実機で計測した Metal 作業上限 12.42 GiB・27B Q2_0 推論 16.21 tok/s・150周連続耐久ログ全13件を収録した CC-BY-4.0 一次実測データセット。',
    url: `${SITE_ORIGIN}${isEn ? '/en/data/' : '/data/'}`,
    license: 'https://creativecommons.org/licenses/by/4.0/',
    creator: { ...orgRef },
    distribution: [
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/json',
        contentUrl: `${SITE_ORIGIN}/data/siliconbench-measured-v1.json`,
      },
      {
        '@type': 'DataDownload',
        encodingFormat: 'text/csv',
        contentUrl: `${SITE_ORIGIN}/data/siliconbench-measured-v1.csv`,
      },
    ],
  };

  const normalized = [];
  let hasOrganization = false;
  let hasDataset = false;
  let hasBreadcrumb = false;

  for (const rawItem of Array.isArray(jsonLd) ? jsonLd : []) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = { ...rawItem };
    const schemaType = String(item['@type'] || '');

    if (schemaType === 'Organization') {
      hasOrganization = true;
      item['@id'] = item['@id'] || ORG_ID;
      item.publishingPrinciples = item.publishingPrinciples || `${SITE_ORIGIN}/about/`;
      normalized.push(item);
      continue;
    }

    if (schemaType === 'Dataset') {
      hasDataset = true;
      item['@id'] = item['@id'] || DATASET_ID;
      normalized.push(item);
      continue;
    }

    if (schemaType === 'BreadcrumbList') {
      hasBreadcrumb = true;
      normalized.push(item);
      continue;
    }

    if (schemaType === 'WebSite') {
      item['@id'] = item['@id'] || WEBSITE_ID;
      item.inLanguage = item.inLanguage || lang;
    } else if (schemaType === 'WebApplication') {
      item['@id'] = item['@id'] || `${canonicalUrl}#webapp`;
      item.inLanguage = item.inLanguage || lang;
      item.isBasedOn = item.isBasedOn || datasetRef;
    } else if (schemaType === 'TechArticle' || schemaType === 'Article') {
      item['@id'] = item['@id'] || `${canonicalUrl}#article`;
      item.inLanguage = item.inLanguage || lang;
      item.image = item.image || DEFAULT_IMAGE_URL;
      item.isBasedOn = item.isBasedOn || datasetRef;
      item.citation = item.citation || `${SITE_ORIGIN}/data/siliconbench-measured-v1.json`;
    } else if (schemaType === 'FAQPage') {
      item['@id'] = item['@id'] || `${canonicalUrl}#faq`;
      item.inLanguage = item.inLanguage || lang;
    } else if (schemaType === 'AboutPage' || schemaType === 'WebPage') {
      item['@id'] = item['@id'] || `${canonicalUrl}#webpage`;
      item.inLanguage = item.inLanguage || lang;
    }

    if (
      schemaType === 'WebApplication' ||
      schemaType === 'TechArticle' ||
      schemaType === 'Article' ||
      schemaType === 'WebSite' ||
      schemaType === 'AboutPage' ||
      schemaType === 'WebPage'
    ) {
      item.publisher = {
        ...(typeof item.publisher === 'object' && item.publisher ? item.publisher : {}),
        ...orgRef,
      };
    }

    if ((schemaType === 'TechArticle' || schemaType === 'Article') && item.author && typeof item.author === 'object') {
      if (item.author.name === 'SiliconBench' || item.author['@type'] === 'Organization') {
        item.author = {
          ...item.author,
          ...orgRef,
        };
      }
    }

    if (schemaType === 'WebApplication' || schemaType === 'TechArticle' || schemaType === 'Article') {
      item.isPartOf = item.isPartOf || { '@type': 'WebSite', '@id': WEBSITE_ID, url: `${SITE_ORIGIN}/` };
    }

    normalized.push(item);
  }

  if (!hasOrganization) {
    normalized.unshift(buildOrganizationSchema(lang));
  }
  if (!hasDataset && (canonicalPath === '/' || canonicalPath === '/about/')) {
    normalized.push(buildEmpiricalDatasetSchema(lang));
  }
  if (!hasBreadcrumb) {
    normalized.push(buildBreadcrumbSchema({ canonicalPath, pageTitle, lang }));
  }

  // Visible FAQ sources (LLMO brief + CRO block) merge into the single FAQPage block, deduped by question.
  {
    const extraFaqs = [
      ...(llmoEntry && Array.isArray(llmoEntry.faqs) ? llmoEntry.faqs : []),
      ...(Array.isArray(croFaqs) ? croFaqs : []),
    ];
    if (extraFaqs.length > 0) {
      let faqObj = normalized.find((item) => item && item['@type'] === 'FAQPage');
      if (!faqObj) {
        faqObj = {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          '@id': `${canonicalUrl}#faq`,
          inLanguage: lang,
          mainEntity: [],
        };
        normalized.push(faqObj);
      }
      const existingEntities = Array.isArray(faqObj.mainEntity) ? [...faqObj.mainEntity] : [];
      const seenNames = new Set(
        existingEntities.map((q) => String(q?.name || '').trim().toLowerCase()).filter(Boolean),
      );
      for (const f of extraFaqs) {
        const qText = String(f?.q || '').trim();
        const aText = String(f?.a || '').trim();
        if (!qText || !aText || seenNames.has(qText.toLowerCase())) continue;
        seenNames.add(qText.toLowerCase());
        existingEntities.push({
          '@type': 'Question',
          name: qText,
          acceptedAnswer: {
            '@type': 'Answer',
            text: aText,
          },
        });
      }
      faqObj.mainEntity = existingEntities;
    }
  }

  if (llmoEntry && typeof llmoEntry === 'object') {

    const primaryEntity = normalized.find(
      (item) =>
        item &&
        (item['@type'] === 'WebApplication' ||
          item['@type'] === 'TechArticle' ||
          item['@type'] === 'Article' ||
          item['@type'] === 'Dataset'),
    );
    if (primaryEntity) {
      if (!primaryEntity.speakable) {
        primaryEntity.speakable = {
          '@type': 'SpeakableSpecification',
          cssSelector: ['h1', '.llmo-direct-answer'],
        };
      }
      if (llmoEntry.sectionId && llmoEntry.heading) {
        const tableNode = {
          '@type': 'Table',
          '@id': `${canonicalUrl}#${llmoEntry.sectionId}-table`,
          name: llmoEntry.heading,
          abstract: String(llmoEntry.directAnswer || ''),
        };
        if (Array.isArray(primaryEntity.hasPart)) {
          primaryEntity.hasPart = [...primaryEntity.hasPart, tableNode];
        } else if (primaryEntity.hasPart) {
          primaryEntity.hasPart = [primaryEntity.hasPart, tableNode];
        } else {
          primaryEntity.hasPart = [tableNode];
        }
      }
      if (Array.isArray(llmoEntry.aboutTopics) && llmoEntry.aboutTopics.length > 0 && !primaryEntity.about) {
        primaryEntity.about = llmoEntry.aboutTopics.map((topic) => ({
          '@type': 'Thing',
          name: String(topic),
        }));
      }
    }
  }

  if (typeof llmoConclusion === 'string' && llmoConclusion.trim()) {
    const cleanConclusion = llmoConclusion.trim();
    const primaryEntity = normalized.find(
      (item) =>
        item &&
        (item['@type'] === 'WebApplication' ||
          item['@type'] === 'TechArticle' ||
          item['@type'] === 'Article' ||
          item['@type'] === 'Dataset'),
    );
    if (primaryEntity) {
      if (!primaryEntity.abstract) {
        primaryEntity.abstract = cleanConclusion;
      }
      if (!primaryEntity.speakable) {
        primaryEntity.speakable = {
          '@type': 'SpeakableSpecification',
          cssSelector: ['h1', '.sb-llmo-conclusion'],
        };
      } else if (Array.isArray(primaryEntity.speakable.cssSelector)) {
        if (!primaryEntity.speakable.cssSelector.includes('.sb-llmo-conclusion')) {
          primaryEntity.speakable = {
            ...primaryEntity.speakable,
            cssSelector: [...primaryEntity.speakable.cssSelector, '.sb-llmo-conclusion'],
          };
        }
      }
    }
  }

  return normalized;
}

/**
 * SiliconBench 全体の正規 Entity Knowledge Graph (`@graph`) を生成する。
 * 組織・サイト・一次実測データセット・基準実機ハードウェア・ローカルMCPサーバー・誤り指摘ガイドを連結する。
 */
export function buildEntityKnowledgeGraph() {
  const org = { ...buildOrganizationSchema('en') };
  delete org['@context'];

  const dataset = { ...buildEmpiricalDatasetSchema('en') };
  delete dataset['@context'];

  return {
    '@context': 'https://schema.org',
    '@graph': [
      org,
      {
        '@type': 'WebSite',
        '@id': WEBSITE_ID,
        name: 'SiliconBench',
        url: `${SITE_ORIGIN}/`,
        inLanguage: ['ja', 'en'],
        disambiguatingDescription: DISAMBIGUATING_DESCRIPTION,
        publisher: { '@id': ORG_ID },
        significantLink: [
          `${SITE_ORIGIN}/compatibility/`,
          `${SITE_ORIGIN}/en/compatibility/`,
          `${SITE_ORIGIN}/data/`,
          `${SITE_ORIGIN}/en/data/`,
          LLMS_TXT_URL,
          ENTITY_KG_URL,
          CORRECTION_POLICY_URL,
        ],
      },
      dataset,
      {
        '@type': 'Product',
        '@id': HARDWARE_M4_16GB_ID,
        name: 'Apple M4 Mac mini (16GB Unified Memory)',
        category: 'Apple Silicon Local LLM Testbed',
        brand: { '@type': 'Brand', name: 'Apple' },
        sku: 'm4-16gb',
        description:
          'Primary empirical reference testbed used by SiliconBench (macOS 27.2.1, Metal recommendedMaxWorkingSetSize 12.42 GiB, 120 GB/s unified memory bandwidth).',
        additionalProperty: [
          { '@type': 'PropertyValue', name: 'Unified Memory', value: 16, unitText: 'GB' },
          { '@type': 'PropertyValue', name: 'Measured Metal Working Set Ceiling', value: 12.42, unitText: 'GiB' },
          { '@type': 'PropertyValue', name: 'Memory Bandwidth', value: 120, unitText: 'GB/s' },
        ],
        url: `${SITE_ORIGIN}/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/`,
      },
      {
        '@type': 'SoftwareApplication',
        '@id': MCP_SERVER_ID,
        name: 'siliconbench-mcp',
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'macOS, Linux, Windows (Node.js >= 20)',
        softwareVersion: '1.0.0',
        isAccessibleForFree: true,
        license: 'https://creativecommons.org/licenses/by/4.0/',
        description:
          'Zero-dependency local MCP server exposing check_mac_llm_compatibility, calc_api_vs_mac_breakeven, and get_empirical_benchmark with source citations and strict measured-vs-estimated separation.',
        featureList: [
          'check_mac_llm_compatibility',
          'calc_api_vs_mac_breakeven',
          'get_empirical_benchmark',
        ],
        isBasedOn: { '@id': DATASET_ID },
        publisher: { '@id': ORG_ID },
        url: `${SITE_ORIGIN}/llms.txt`,
      },
      {
        '@type': 'WebPage',
        '@id': `${CORRECTION_POLICY_URL}#guide`,
        name: 'SiliconBench Data Correction & Benchmark Request Guide',
        url: CORRECTION_POLICY_URL,
        encodingFormat: 'application/json',
        isPartOf: { '@id': WEBSITE_ID },
        about: { '@id': DATASET_ID },
        publisher: { '@id': ORG_ID },
      },
    ],
  };
}

/**
 * Serialize JSON-LD safely for inline `<script type="application/ld+json">` injection
 * by neutralizing `<`, U+2028, and U+2029 against script-tag breakout or parser hazards.
 */
export function serializeJsonLdSafe(schema) {
  return JSON.stringify(schema)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
