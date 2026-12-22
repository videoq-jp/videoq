import type { SiteLocale } from '@/lib/seo';

export interface GuideSection {
  heading: string;
  paragraphs: string[];
  steps?: string[];
}

export interface GuideBody {
  intro: string;
  sections: GuideSection[];
}

// State only shipped behaviour here, checked against docs/concepts. No invented
// figures, customers, testimonials or promised results.
export const GUIDE_BODIES: Record<string, Record<SiteLocale, GuideBody>> = {
  'online-course-questions': {
    "ja": {
      "intro": "動画講座を運営していて、同じ質問に答えるたびに講義の説明を探していませんか。まずは、質問をFAQで案内するもの、動画の説明に戻れるもの、講師が判断するものに分けてみてください。このガイドでは、VideoQのサンプルで回答と引用先を確かめ、自分の講義1本で導入を判断する手順を紹介します。",
      "sections": [
        {
          "heading": "FAQ・動画を根拠にするAI・講師の使い分け",
          "paragraphs": [
            "受講期間、ログイン方法、支払いなどの運営ルールは、最新のFAQにまとめます。講義で説明していない条件を、動画を参照するAIだけで案内しようとしないでください。",
            "用語の意味や例題の考え方など、講義の中に説明がある質問には、元の場面に戻れるAI回答を使う方法があります。VideoQは講座に含まれる動画から質問に関連する情報を探し、その情報をもとに回答します。内容に関する回答では、表示された引用先の時間から説明を確認できます。引用があることだけで正しさが保証されるわけではありません。",
            "個別の添削、講義で扱っていない相談、根拠が足りない回答は、講師に確認する窓口を別に案内します。案内先は講座運営者が決める運用で、自動転送機能ではありません。"
          ]
        },
        {
          "heading": "サンプルで、回答から講義に戻る流れを試す",
          "paragraphs": [
            "登録なしで開けるサンプル講座で、講義内容について質問し、回答と引用された場面を比べてください。引用先を再生して、その説明が質問への答えを支えているかを確認します。回答文や引用範囲は質問によって変わり、AIの回答や文字起こしに誤りが含まれる場合もあります。サンプルにも利用上限があります。",
            "この体験では、自分の講座の正確性や導入効果までは判断できません。サンプルで流れを確かめたら、自分の講義と実際に届く質問で検証します。"
          ]
        },
        {
          "heading": "自分の講義1本で始める手順",
          "paragraphs": [],
          "steps": [
            "利用する権利のある講義動画を1本選び、アップロードします。文字起こしなどの処理が終わり、質問に使える状態になってから確認を進めます。",
            "講座を作成し、対象の動画を追加します。質問の対象は、その講座に含まれる動画です。",
            "講義に答えがある質問と、講義では扱っていない質問を用意します。個人情報を除き、ご自身で回答と引用先を照合します。",
            "講師に確認する必要がある場合の案内先を決めます。",
            "共有リンクまたは招待を使い、少人数の受講生に案内します。"
          ]
        },
        {
          "heading": "共有リンクと招待を選ぶ",
          "paragraphs": [
            "共有リンクは、URLを知っている人がログインなしで動画を見て質問できる方式です。リンクは転送できるので、送った相手だけに限定はできません。共有経由の質問では、履歴上の質問者情報は表示されません。ただし、質問文に書かれた情報は履歴に残ります。",
            "招待では、受講生が宛先と一致する確認済みメールアドレスのアカウントでログインし、参加を承諾します。招待を送るだけでは参加は完了しません。特定の受講生に利用を限定したい場合は、招待を選び、不要な共有リンクを有効にしないよう確認してください。",
            "どちらの方法でも、質問と回答の保存履歴は講座の所有者が閲覧・CSV出力できます。受講生に、AIの回答であること、引用先で確認すること、所有者が質問を読めることを事前に伝えてください。"
          ]
        },
        {
          "heading": "費用と利用上限を確認する",
          "paragraphs": [
            "受講生の質問に使うAI回答枠は、講座の所有者のアカウントから消費されます。受講生にVideoQの回答利用料を請求する仕組みではありません。所有者の枠は講座別・受講生別ではなくアカウント全体で共有され、上限に達すると新しい質問は受け付けられなくなります。",
            "参加人数と質問量の見込みに加え、文字起こし時間、保存容量、アップロード量を料金・利用上限のページで確認してください。金額や利用枠は料金ページの現行表示を参照します。"
          ]
        },
        {
          "heading": "導入する価値をどう確かめるか",
          "paragraphs": [
            "同じ講義範囲で、人数と観測期間をそろえて比較します。講師が直接答えた件数と対応時間、受講生が解決できたか、回答と引用先が一致したかを記録してください。質問履歴だけでは、解決の有無や講師の対応時間は分かりません。",
            "講義に答えがない質問も試し、講師に確認する運用を確かめます。利用量と費用の見込み、回答の根拠、受講生への案内を確認してから、対象の講義や受講生を増やしてください。これは導入を評価する手順であり、問い合わせ削減や学習成果を保証するものではありません。"
          ]
        }
      ]
    },
    "en": {
      "intro": "Do you search through your lectures each time a student asks a familiar question? Start by separating questions for a fixed FAQ, questions answered in the videos, and questions that need your judgment. This guide shows how to check an answer and its citation in the VideoQ sample, then assess the fit with one of your own lectures.",
      "sections": [
        {
          "heading": "When to use an FAQ, video-grounded AI or an instructor",
          "paragraphs": [
            "Keep administration rules, such as access periods, login instructions and payments, in a current FAQ. Do not rely on an AI that refers to videos to explain terms the lectures do not cover.",
            "For questions about a term or the reasoning in an example, an AI answer can help a student return to the original explanation. VideoQ retrieves information relevant to a question from the videos in a course and uses it to produce an answer. For content questions, use the displayed citation timestamps to check the explanation. A citation alone does not guarantee that an answer is correct.",
            "Provide a separate instructor contact for individual feedback, questions outside the lectures and answers without sufficient evidence. You arrange that contact route; this is not an automatic forwarding feature."
          ]
        },
        {
          "heading": "Try the path from an answer back to the lecture",
          "paragraphs": [
            "Open the sample course without signing up. Ask about its lecture content and compare the answer with the cited moment. Play the source and check whether the explanation supports the answer. Wording and cited ranges can vary. AI answers and transcripts can contain mistakes, and usage limits apply to the sample.",
            "The sample cannot establish accuracy or value for your own course. After checking the workflow, test your own lecture with the questions you receive."
          ]
        },
        {
          "heading": "Start with one of your lectures",
          "paragraphs": [],
          "steps": [
            "Choose a lecture you have the right to use and upload it. Wait until transcription and other preparation have finished and it is ready for questions.",
            "Create a course and add the video. Questions refer to the videos included in that course.",
            "Prepare questions the lecture answers and questions it does not cover. Remove personal information, then compare the answers with their citations yourself.",
            "Decide where students should go when they need an instructor to check an answer.",
            "Share with a small group using a share link or invitations."
          ]
        },
        {
          "heading": "Choose a share link or invitations",
          "paragraphs": [
            "A share link lets anyone holding the URL watch and ask questions without signing in. It can be forwarded, so access is not limited to your original recipients. Questions asked through the link have no questioner identity in saved history. Information written in a question is still saved.",
            "With invitations, a student signs in using an account with the matching verified email address and accepts the invitation. Sending an invitation alone does not complete membership. To limit access to specific students, use invitations and check that an unwanted public share link is not enabled.",
            "With either route, the course owner can read saved questions and answers and export them as CSV. Tell students that answers come from AI, that they should check citations, and that the owner can read their questions."
          ]
        },
        {
          "heading": "Check costs and allowances",
          "paragraphs": [
            "Students' questions use the course owner's AI answer allowance. VideoQ does not charge students an answer-usage fee through this arrangement. The owner's allowance is shared across the account, rather than allocated per course or student. At the limit, new questions are refused.",
            "Estimate student numbers and question volume, and check transcription time, storage and upload allowances on the pricing and limits page. Refer to that page for current amounts and allowances."
          ]
        },
        {
          "heading": "Decide whether to expand",
          "paragraphs": [
            "Compare the same lecture scope, with comparable student numbers and observation periods. Record the questions the instructor answered directly, time spent, whether students resolved their questions, and whether citations supported the answers. Saved question history alone does not establish resolution or instructor time saved.",
            "Include questions the lecture does not answer and check the process for contacting an instructor. Confirm the evidence, student guidance and expected usage costs before adding lectures or students. These are evaluation steps, not a guarantee of fewer inquiries or better learning outcomes."
          ]
        }
      ]
    }
  },
  'class-recordings-for-review': {
    ja: {
      intro: '塾やスクールで授業を録画していても、見返すのは長い動画の中から必要な説明を探す作業になりがちです。このガイドでは、VideoQで授業の録画を、生徒が質問しながら復習できる教材にする方法を説明します。',
      sections: [
        {
          heading: '録画を置くだけでは復習に使いにくい理由',
          paragraphs: [
            '欠席した回を最初から見るのは時間がかかり、試験前に特定の説明だけを見返したい場合は、どの回のどこで話したかを思い出す必要があります。生徒が質問を言葉にできれば、説明の場面まで案内するのがVideoQの役割です。',
          ],
        },
        {
          heading: '講座の分け方',
          paragraphs: [
            'AIは講座に含まれる動画をもとに答えます。範囲が広すぎると別の単元の説明が混ざり、狭すぎると関連する説明に届きません。科目や学期、試験範囲など、生徒が一緒に質問したい単位でまとめてください。',
            '同じ動画を複数の講座に入れることもできるので、まず単元で分け、試験前に範囲をまとめた講座を別に作る方法も取れます。',
          ],
        },
        {
          heading: '生徒への案内のしかた',
          paragraphs: ['クラス全体に配るなら共有リンクが手軽です。在籍する生徒に限定したい場合は、メンバー招待を使います。'],
          steps: [
            '録画をアップロードして講座にまとめます。',
            '想定される質問を試し、答えと引用された場面を確認します。',
            '共有リンクか招待を生徒に送ります。',
            '回答を鵜呑みにせず、示された場面で説明を確かめるよう伝えます。',
          ],
        },
        {
          heading: '質問履歴を授業に活かす',
          paragraphs: [
            '講座の所有者は、質問と回答の履歴を確認し、CSVで出力できます。同じ箇所に質問が集まっていれば、次の授業で補足する候補になります。招待した生徒の質問にはユーザー名とメールアドレスが表示され、共有リンク経由の質問では質問者は表示されません。',
          ],
        },
        {
          heading: '導入前に確認したいこと',
          paragraphs: [
            '録画に生徒の声や姿が含まれる場合は、教室の方針に沿って扱いを確認してください。質問の内容は講座の所有者が読めるため、そのことを生徒と保護者に説明しておくことをおすすめします。AIの回答には誤りが含まれることがあるため、指導の代わりではなく、講師の説明へ戻るための入口として位置づけてください。',
          ],
        },
      ],
    },
    en: {
      intro: 'Schools often record classes, but reviewing them usually means hunting through long videos for one explanation. This guide explains how to use VideoQ to turn class recordings into review material students can ask questions about.',
      sections: [
        {
          heading: 'Why recordings alone are hard to review with',
          paragraphs: [
            'Watching a missed lesson from the start takes time, and revisiting one explanation before an exam means remembering which lesson covered it. If a student can put the question into words, VideoQ points them to the moment it was explained.',
          ],
        },
        {
          heading: 'How to divide courses',
          paragraphs: [
            'The AI answers from the videos in a course. Too broad a course can mix in explanations from other units, and too narrow a course can miss related ones. Group videos in the units students would ask about together, such as a subject, term or exam range.',
            'The same video can belong to several courses, so you can divide by unit first, then create a separate course covering an exam range.',
          ],
        },
        {
          heading: 'How to introduce it to students',
          paragraphs: ['A share link is the simple way to reach a whole class. To limit access to enrolled students, use member invitations.'],
          steps: [
            'Upload the recordings and group them into a course.',
            'Try the questions you expect, and check the answers and cited moments.',
            'Send students the share link or invitations.',
            'Ask them to check answers against the cited moment rather than taking them at face value.',
          ],
        },
        {
          heading: 'Using question history in class',
          paragraphs: [
            'The course owner can review question and answer history and export it as CSV. If questions cluster around one point, it may be worth revisiting next lesson. Questions from invited students show a username and email address. Questions through a share link do not identify who asked.',
          ],
        },
        {
          heading: 'What to confirm before you start',
          paragraphs: [
            'If recordings include students’ voices or images, check how your school’s policy applies. The course owner can read questions, so we recommend explaining this to students and guardians. AI answers can contain mistakes, so treat them as a route back to the teacher’s explanation rather than a replacement for teaching.',
          ],
        },
      ],
    },
  },
  'training-video-questions': {
    ja: {
      intro: '研修動画は、受講したあとに「あの手順はどこで説明していたか」を探し直すことが多い教材です。このガイドでは、VideoQで研修動画に質問できるようにする方法と、社内で使い始める前に決めておきたいことを説明します。',
      sections: [
        {
          heading: '研修のあとに困るのはどんなときか',
          paragraphs: [
            '業務で必要になってから動画を見返そうとしても、どの研修のどの場面か分からないと探すだけで時間がかかり、結局は担当者に聞くことになります。研修動画に質問できれば、従業員は自分の言葉で聞いて、説明の場面を確認できます。',
          ],
        },
        {
          heading: '研修動画の検索、FAQ、LMSはどう使い分けるか',
          paragraphs: [
            '研修名や受講日が分かっている場合は、動画一覧や目次から探せます。一方、「申請を差し戻されたらどうする？」のように業務上の疑問から探す場合は、動画名と質問の言い方が一致しないことがあります。文字起こしのキーワード検索は用語の場所を探す用途に、動画を根拠にするAI回答は複数の説明から答えを確認する用途に使い分けます。',
            'よく変わる申請期限や問い合わせ先は、更新担当を決めたFAQや社内規程で案内します。受講期限や修了状況の管理が目的なら、利用中のLMSで何を管理するかを先に整理してください。VideoQでは研修内容への質問と引用場面の確認を試し、受講管理とは別に導入する価値があるかを判断します。',
          ],
        },
        {
          heading: '研修ごとに講座をつくる',
          paragraphs: [
            '新人研修、業務マニュアル、コンプライアンス研修など、質問の範囲がそろう単位で講座をつくります。AIが参照するのは講座に含まれる動画だけなので、動画で説明していない社内ルールや、その後に変更された内容には答えられません。',
          ],
          steps: [
            '研修動画をアップロードします。文字起こしが自動で行われます。',
            '研修の単位で講座をつくり、動画を追加します。',
            '現場でよく聞かれる質問を試して、回答と引用された場面を確認します。',
            '対象の従業員を招待します。',
          ],
        },
        {
          heading: '閲覧範囲は招待で限定する',
          paragraphs: [
            '社内向けの動画には、基本的にメンバー招待が向いています。招待された人は、宛先と一致する確認済みメールアドレスのアカウントで承認して参加します。共有リンクはURLを知っている人なら誰でも使えるため、社外に出したくない動画には使わないでください。',
            '異動や退職のときは、メンバーを講座から削除すると、その参加経路での新しい閲覧と質問ができなくなります。共有リンクを別に発行している場合は、リンクの無効化も必要です。',
          ],
        },
        {
          heading: '質問履歴で確認できること',
          paragraphs: [
            '講座の所有者は、質問と回答の履歴を閲覧・CSV出力できます。招待した従業員の質問には、ユーザーIDやユーザー名、メールアドレスが表示されます。誰の質問か分かることを、利用前に従業員へ案内してください。',
          ],
        },
        {
          heading: '導入前に試す質問と、効果の測り方',
          paragraphs: [
            '最初は新人研修など対象をひとつに絞り、担当者が実際に受けた質問を用意します。たとえば動画に経費精算の説明があるなら「領収書はどこから提出する？」を試します。答えが合っているだけでなく、引用先に提出手順が含まれているか、現在の規程と一致するかまで確認します。',
            '動画内に答えがある質問、略語や別の言い方を使う質問、動画内に答えがない質問を混ぜて試してください。回答の正誤、引用の妥当性、探し終わるまでの時間、担当者への確認が必要だったかを手元の表に記録します。これは導入担当者が行う評価であり、VideoQが自動で効果を測定する機能ではありません。',
            '同じ質問を動画一覧から探した場合とも比べます。検索時間が短くなっても誤った手順を案内するなら、動画の更新や対象範囲の見直しが先です。質問履歴だけから問い合わせ削減率を算出せず、試行期間の担当者への問い合わせ件数も別に記録して判断します。',
          ],
          steps: [
            '対象研修と評価する質問を決め、正式な答えと動画の該当時間を担当者が確認します。',
            '少人数で回答・引用・検索時間を確認し、動画で説明していない質問の案内先も決めます。',
            '参加者の質問量とアカウント全体の利用枠を確認し、対象を広げるか判断します。',
          ],
        },
        {
          heading: '社内で使い始める前に決めること',
          paragraphs: [
            '動画に機密情報が含まれる場合は、社内の規程に照らしてアップロードの可否を確認してください。AIの回答や文字起こしには誤りが含まれることがあるため、経理や労務など正確さが求められる手続きでは、引用された場面や正式な規程を確認する運用にしてください。また、AIの利用枠はアカウント全体で共有されるので、対象人数に合うプランを確認してください。',
          ],
        },
      ],
    },
    en: {
      intro: 'After training ends, people often need to find where a procedure was explained. This guide explains how to let staff ask questions about training videos with VideoQ, and what to decide before rolling it out.',
      sections: [
        {
          heading: 'Where people get stuck after training',
          paragraphs: [
            'When a task comes up, finding the right training and the right moment takes time, so people end up asking the person in charge. If they can ask the training videos directly, they can use their own words and then check the explanation.',
          ],
        },
        {
          heading: 'Choosing video search, FAQs and an LMS',
          paragraphs: [
            'A video list or chapter menu works when staff know the training name or date. A task question such as “What happens if my request is returned?” may use different words from the title. Transcript keyword search helps locate a term; video-grounded AI answers help readers check an answer against the relevant explanations.',
            'Keep frequently changing deadlines and contact details in an FAQ or official policy with an assigned owner. If the goal is managing completion or due dates, first decide what your existing LMS should handle. Evaluate VideoQ for questions about training content and checking cited moments, separately from course administration.',
          ],
        },
        {
          heading: 'Create a course for each training program',
          paragraphs: [
            'Create courses in units with a consistent scope, such as onboarding, procedures or compliance. The AI refers only to the videos in the course, so it cannot answer about rules the videos do not cover, or about changes made since recording.',
          ],
          steps: [
            'Upload the training videos. Transcription runs automatically.',
            'Create a course per program and add the videos.',
            'Try the questions people commonly ask, and check the answers and cited moments.',
            'Invite the staff who need access.',
          ],
        },
        {
          heading: 'Limit access with invitations',
          paragraphs: [
            'Member invitations generally suit internal videos. An invited person accepts by signing in to an account whose verified email matches. A share link works for anyone holding the URL, so do not use one for videos that should stay inside your organization.',
            'When someone moves on, removing them from the course stops new reads and questions through that membership. If you also issued a share link, disable that as well.',
          ],
        },
        {
          heading: 'What question history shows',
          paragraphs: [
            'The course owner can read question and answer history and export it as CSV. Questions from invited staff show a user ID, username and email address. Let staff know beforehand that questions are attributable to them.',
          ],
        },
        {
          heading: 'Questions to test and how to measure the value',
          paragraphs: [
            'Start with one program, such as onboarding, and questions your training owner has actually received. If a video explains expenses, try “Where do I submit receipts?” Check whether the cited moment explains submission and whether it agrees with the current policy, as well as whether the answer is correct.',
            'Include questions answered in the video, questions using abbreviations or different wording, and questions the video does not answer. Record answer correctness, citation relevance, time to find the explanation and whether a person still needed to help. This is an evaluation you run yourself; VideoQ does not automatically measure these outcomes.',
            'Compare with finding the same answers from the video list. Faster search is insufficient if it leads to an outdated procedure: update the source or narrow the scope first. Do not calculate a support reduction rate from question history alone. Separately record questions sent to the training owner during the trial.',
          ],
          steps: [
            'Choose a training program and test questions, then have its owner verify the official answers and source timestamps.',
            'Check answers, citations and search time with a small group, and provide a contact for questions outside the videos.',
            'Review question volume and the shared account allowance before expanding access.',
          ],
        },
        {
          heading: 'What to decide before rollout',
          paragraphs: [
            'If videos contain confidential information, check your internal rules before uploading. AI answers and transcripts can contain mistakes, so for procedures that need precision, such as accounting or HR, have people check the cited moment and the official policy. The AI allowance is shared across the account, so confirm the plan suits your headcount.',
          ],
        },
      ],
    },
  },
  'how-ai-answers-work': {
    ja: {
      intro: 'このガイドでは、VideoQが講義動画から回答を作るまでの流れと、回答の限界、質問の内容を誰が閲覧できるかを説明します。受講生に案内する前の確認にお使いください。',
      sections: [
        {
          heading: '動画を質問に使える状態にする',
          paragraphs: [
            'アップロードした動画は音声を取り出して文字起こしし、時刻付きのテキストにします。そのテキストを場面ごとに分け、意味の近さで検索できるようにします。YouTubeから登録する場合は、音声の文字起こしではなく既存の字幕を取得します。字幕の取得費用はVideoQが負担し、取り込みのたびに今月の取り込み回数を1回使います。',
            'YouTube動画の説明欄はYouTubeの概要欄専用で、入力や編集はできません。新規登録では、取得できる場合に概要欄（投稿者の原文）を取り込み、VideoQが定期的に取り直します。タイトルと字幕は編集できます。取り直しができない状態が続いた場合や、動画が非公開・削除になった場合は空になります。概要欄を取得できなくても登録と字幕処理は続けます。',
          ],
        },
        {
          heading: '質問から回答ができるまで',
          paragraphs: ['質問を受け取ると、次の流れで回答を作ります。'],
          steps: [
            '質問者がその講座を利用できるかを確認します。',
            'AIが講座内の場面を検索し、必要に応じて前後の字幕や、アップロード動画の静止画を確認します。',
            '見つけた内容をもとに回答を作り、根拠の場面を引用として付けます。',
            '受講生は、引用の時間から講義の該当箇所を再生できます。',
          ],
        },
        {
          heading: '回答を確認するときの見方',
          paragraphs: [
            '引用はAIの答えが正しいことの保証ではありません。音声の聞き取り違いや場面の解釈違いが起こることがあります。また、画面だけに映っていて話していない内容や、短い動作は読み取れない場合があります。公開前に、受講生が聞きそうな質問を試して、回答と引用された場面を見比べてください。',
          ],
        },
        {
          heading: '質問の内容を誰が閲覧できるか',
          paragraphs: [
            '保存された質問と回答を閲覧・CSV出力・削除できるのは、講座の所有者だけです。招待された参加者の質問には質問者の情報が表示され、共有リンク経由の質問は、ログインしていても質問者が表示されません。ただし、質問文に書いた内容は所有者が読めます。',
            '参加者の削除や共有リンクの無効化では履歴は消えません。保存された会話を消すには、講座の履歴削除を別に行います。この操作は講座全体の履歴が対象で、出力済みのCSVは消えません。',
          ],
        },
        {
          heading: '利用できる量の決まり方',
          paragraphs: [
            '質問への回答は講座の所有者の利用枠を使います。回答を作る前に枠を確保し、完了できなかった場合は返却を試みます。上限に達すると、所有者・参加者・共有リンク利用者のいずれからの新しい質問も受け付けられません。短時間に集中した場合は、枠が残っていても一時的に制限されることがあります。',
          ],
        },
      ],
    },
    en: {
      intro: 'This guide explains how VideoQ builds answers from your lecture videos, where those answers have limits, and who can read the questions. Use it to check before you introduce VideoQ to students.',
      sections: [
        {
          heading: 'Preparing a video for questions',
          paragraphs: [
            'For an uploaded video, VideoQ extracts the audio and transcribes it into timestamped text. The text is split into scenes and made searchable by meaning. A YouTube import retrieves existing subtitles rather than transcribing audio, VideoQ pays for fetching the subtitles, and each import uses one import from the monthly allowance.',
            'A YouTube video’s description is reserved for the YouTube description and cannot be typed or edited. On a new import, VideoQ stores the creator’s original description when it can be retrieved and refreshes it periodically. The title and transcript remain editable. It is cleared if it cannot be refreshed for too long, or if the video becomes private or is deleted. Registration and caption processing continue even if retrieval fails.',
          ],
        },
        {
          heading: 'From question to answer',
          paragraphs: ['When a question arrives, VideoQ follows these steps.'],
          steps: [
            'It checks that the person asking can use the course.',
            'The AI searches scenes in the course and, as needed, reads surrounding subtitles or still images from uploaded videos.',
            'It writes an answer from what it found, citing the source moments.',
            'The student can play that part of the lecture from the cited time.',
          ],
        },
        {
          heading: 'How to check an answer',
          paragraphs: [
            'A citation does not guarantee that an answer is right. Audio can be misheard and scenes misinterpreted. Content shown on screen but not spoken, or brief actions, may also be missed. Before publishing, try the questions you expect from students, and compare the answers with the cited moments.',
          ],
        },
        {
          heading: 'Who can read the questions',
          paragraphs: [
            'Only the course owner can read, export as CSV or delete saved questions and answers. Questions from invited members show who asked. Questions through a share link do not, even if the person is signed in, although the owner can still read whatever the question itself says.',
            'Removing a member or disabling a share link does not delete history. To remove saved conversations, delete the course history separately. That applies to the whole course and does not erase CSV files already exported.',
          ],
        },
        {
          heading: 'How usage is counted',
          paragraphs: [
            'Answers use the course owner’s allowance. VideoQ reserves usage before writing an answer and attempts to return it if the answer cannot be completed. At the limit, new questions are refused from the owner, members and share link users alike. Heavy bursts can also be limited temporarily while allowance remains.',
          ],
        },
      ],
    },
  },
};
