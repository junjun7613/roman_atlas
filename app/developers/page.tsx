import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "データを使う — EpigrAtlas" };

const Code = ({ children }: { children: string }) => (
  <pre className="overflow-auto rounded-[var(--radius)] border border-border bg-card p-3 text-xs">
    {children}
  </pre>
);
const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-8 space-y-3 text-sm leading-relaxed">
    <h2 className="text-lg font-semibold">{title}</h2>
    {children}
  </section>
);

const PARAMETERS: [names: string, meaning: string][] = [
  ["q", "ID・本文・出土地・属州・文献のどこかに含まれる文字列"],
  ["place / province", "出土地・属州。出土地は別名の 1 つでもよい（Calama など）"],
  ["from / to", "年代。この期間と重なる碑文。紀元前は負の数"],
  ["nomen / cognomen", "氏族名・家族名"],
  ["status", "社会的身分"],
  ["position", "官職・役職（表記ゆれを統合）。position_abstract と position_normalized は統合前"],
  ["position_community / _region / _unit / _cult / _iteration / _status / _duty / _other", "官職に付く限定（どの都市の・属州の・部隊の、誰の祭祀の、何回目の、就任の状態、管轄、その他）。position などと併せると、同じ 1 つの官職について成り立つものを返す。今のところ flamen にだけ記録がある"],
  ["benefaction / object", "恵与の種類・対象（対象は structure などの大分類でも、temple などの下位分類でも検索できる）"],
  ["relationship / is / has", "関係の種類・その人の立場（is=son は「誰かの息子」）・相手（has=son は「息子がいる」）"],
  ["community / deity", "共同体の種類・神名"],
  ["scope", "person（既定）は人物に関する条件を同じ 1 人が満たすもの、inscription は碑文のどこかで満たすもの"],
  ["limit / offset", "件数（既定 20、最大 500）と開始位置"],
];

const PYTHON = `import requests

url = "https://epigratlas.com/api/inscriptions"
params = {"place": "Lambaesis", "position": "centurio", "limit": 500}
rows = []
while url:
    page = requests.get(url, params=params).json()
    rows += page["results"]
    url, params = page["next"], None   # next には条件も入っている
print(len(rows), rows[0]["uri"])`;

export default function DevelopersPage() {
  return (
    <main className="mx-auto min-h-[100dvh] w-full max-w-3xl px-6 pt-8 pb-16 text-foreground">
      <Link href="/" className="text-sm text-primary hover:underline">
        ← メインページに戻る
      </Link>
      <h1 className="mt-3 text-3xl font-semibold">データを使う</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        プログラムからデータを取得する方法は 3 つあります。どれも認証は不要で、読み取り専用です。
      </p>

      <Section title="1. 検索 API（JSON）">
        <p>サイトの検索と同じ条件で碑文を探します。条件は URL に書きます。</p>
        <Code>https://epigratlas.com/api/inscriptions?place=Calama&from=100&to=200</Code>
        <table className="w-full border-collapse text-left">
          <tbody>
            {PARAMETERS.map(([names, meaning]) => (
              <tr key={names} className="border-t border-border align-top">
                <th className="w-52 py-1.5 pr-3 font-mono text-xs font-medium">{names}</th>
                <td className="py-1.5">{meaning}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          異なる条件はすべて満たすもの、同じ条件を繰り返すとどれかに当てはまるものを返します（
          <code>province=Numidia&province=Dacia</code>）。結果の全件数は <code>total</code>、
          続きの URL は <code>next</code> に入ります。
        </p>
        <p>条件に使える値と、その件数は、次の URL で調べられます。ほかの条件も組み合わせられます。</p>
        <Code>https://epigratlas.com/api/inscriptions/values?field=position&province=Numidia</Code>
        <Code>{PYTHON}</Code>
        <p>
          <strong>interpretation</strong> の中（人物・団体や神・経歴・恵与・関係・神名・没年齢）は、AI
          が本文から抽出した解釈です。どこまで確認されたかは <code>assessment</code>
          に示します。<code>unassessed</code> は未評価です。
        </p>
      </Section>

      <Section title="2. 碑文ごとのデータ（RDF）">
        <p>碑文の URL に .ttl（Turtle）か .jsonld（JSON-LD）を付けます。来歴と評価も含みます。</p>
        <Code>https://epigratlas.com/inscription/EDCS-26500905.ttl</Code>
      </Section>

      <Section title="3. SPARQL">
        <p>
          <code>https://epigratlas.com/sparql</code> は SPARQL 1.1 Protocol のエンドポイントです。
          書き方と上限は{" "}
          <Link href="/sparql" className="text-primary underline">
            SPARQL の画面
          </Link>{" "}
          にあります。
        </p>
      </Section>
    </main>
  );
}
