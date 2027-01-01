"""Build the real templates against isolated publishing scenarios."""

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[2]
BASE = "/homelab-notes/"


class Publishing(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.site = Path(folder.name)
        for directory in ("assets", "layouts"):
            shutil.copytree(ROOT / directory, self.site / directory)
        shutil.copy(ROOT / "hugo.toml", self.site)
        for section in ("notes", "projects", "about", "search"):
            root = self.site / "content" / section
            root.mkdir(parents=True)
            (root / "_index.md").write_text(f'+++\ntitle = "{section}"\n+++\n')

    def add_record(self, section, slug, day, extra="", body=""):
        post = self.site / "content" / section / f"{slug}.md"
        post.write_text(f'+++\ntitle = "{slug}"\ndate = 2020-01-{day:02d}\n{extra}\n+++\n{body}', encoding="utf-8")

    def add_measured_projects(self):
        shutil.copytree(ROOT / "static/evidence", self.site / "static/evidence")
        self.add_record("projects", "building-a-record-system", 1)
        self.add_record("projects", "restore-check", 2)

    def build(self):
        subprocess.run(
            [os.getenv("HUGO_BIN", "hugo"), "--source", str(self.site), "--quiet", "--panicOnWarning",
             "--baseURL", f"https://example.invalid{BASE}"],
            check=True,
        )

    def html(self, path=""):
        return (self.site / "public" / path / "index.html").read_text(encoding="utf-8")

    def acts(self):
        return re.findall(r'<section class="act[^"]*" id="([^"]+)"', self.html())


class Home(Publishing):
    def test_film_is_whole_before_anything_is_published(self):
        self.build()
        self.assertEqual(self.acts(), ["surface", "refraction", "dive", "feather", "foam", "contact"])
        html = self.html()
        self.assertIn(f'href="{BASE}projects/">만든 것부터 보기', html)
        self.assertNotIn('id="brief"', html)
        self.assertNotIn("alcedo-portfolio.pdf", html)

    def test_measured_projects_show_the_published_results(self):
        self.add_measured_projects()
        self.build()
        self.assertEqual(self.acts()[3:5], ["restore", "release"])
        html = self.html()
        restore = html.split('id="restore"', 1)[1].split('id="release"', 1)[0]
        release = html.split('id="release"', 1)[1].split('id="feather"', 1)[0]
        report = json.loads((ROOT / "static/evidence/restore-3d8a1a0.json").read_text())
        self.assertIn('id="reading"', restore)  # the address printed on earlier summaries
        self.assertIn(f'파일 {report["cases"][0]["files"]}개 중', restore)
        self.assertEqual(restore.count('name="restore"'), len(report["cases"]))
        self.assertIn(f'href="{BASE}projects/restore-check/"', restore)

        report = json.loads((ROOT / "static/evidence/release-3d8a1a0.json").read_text())
        verdict = {"pass": "통과", "block": "차단"}
        shown = re.findall(r'class="was is-(\w+)">(.+?)</b><b class="now is-(\w+)">(.+?)</b>', release)
        self.assertEqual(shown, [(c["before"], verdict[c["before"]], c["after"], verdict[c["after"]]) for c in report["cases"][1:]])

        brief = html.split('id="brief"', 1)[1].split("</dialog>", 1)[0]
        for slug in ("restore-check", "building-a-record-system"):
            self.assertIn(f'href="{BASE}projects/{slug}/"', brief)

    def test_a_figure_brings_a_record_to_the_home_page(self):
        self.add_record("projects", "plain", 9)
        self.add_record("projects", "numbered", 1, 'figure = "42"\nfigureLabel = "측정한 값"')
        self.add_record("notes", "quiet", 9)
        self.add_record("notes", "blank", 8, 'figure = ""')  # as the archetype leaves it
        for day in range(1, 5):
            self.add_record("notes", f"entry-{day}", day, f'figure = "{day}0"')
        self.build()
        scenes = self.html().split('id="note-0"', 1)[1].split('id="feather"', 1)[0]
        self.assertEqual(re.findall(r'data-figure="(\d+)"', scenes), ["42", "40", "30", "20"])
        self.assertEqual(re.findall(r'data-label="([^"]+)"', scenes), ["프로젝트", "노트"])
        self.assertIn('<p class="figure-label">측정한 값</p>', scenes)
        for slug in ("plain", "quiet", "blank", "entry-1"):
            self.assertNotIn(f"/{slug}/", self.html())
        self.assertEqual(scenes.count("노트 전체 보기"), 1)

    def test_summary_sheet_is_linked_only_when_it_exists(self):
        self.add_measured_projects()
        self.build()
        for path in ("", "about", "projects"):
            self.assertNotIn("alcedo-portfolio.pdf", self.html(path))
        (self.site / "static/alcedo-portfolio.pdf").write_bytes(b"%PDF-1.7")
        self.build()
        for path in ("", "about", "projects"):
            self.assertIn(f'href="{BASE}alcedo-portfolio.pdf"', self.html(path))

    def test_old_tour_links_reach_the_home_page(self):
        shutil.copytree(ROOT / "content/tour", self.site / "content/tour")
        self.build()
        tour = self.html("tour")
        self.assertIn(f'href="{BASE}"', tour)
        self.assertIn("location.replace(", tour)
        self.assertNotIn("/tour/", (self.site / "public/sitemap.xml").read_text(encoding="utf-8"))

    def test_every_page_carries_the_film_and_valid_loading_hints(self):
        self.add_record("notes", "sample", 1)
        self.build()
        for path in ("", "notes", "notes/sample", "search", "tags"):
            html = self.html(path)
            self.assertEqual(html.count('<canvas id="film"'), 1, path)
            self.assertRegex(html, r'data-builder="/homelab-notes/js/builder\.[0-9a-f]+\.js"')
            rules = html.split('<script type="speculationrules">', 1)[1].split("</script>", 1)[0]
            self.assertIn('"/homelab-notes/*"', rules)
            self.assertIn("prefetch", json.loads(rules))
            if path:
                self.assertIn("data-shot=", html, path)


class Archives(Publishing):
    def test_empty_archives_skip_filters_and_lists(self):
        self.build()
        for section in ("projects", "notes"):
            html = self.html(section)
            self.assertIn('class="empty-list"', html)
            for name in ("topic-picker", "tag-filter", "record-list"):
                self.assertNotIn(f'class="{name}"', html)
        search = self.html("search")
        self.assertIn("아직 공개한 기록이 없습니다.", search)
        self.assertNotIn('id="page-search"', search)

    def test_search_has_a_static_list_without_the_index_or_javascript(self):
        self.add_record("projects", "one", 1)
        self.add_record("notes", "two", 2)
        source = self.site / "content/notes/two.md"
        source.write_text(source.read_text().replace('"two"', '"<b>記録</b> 👩🏽‍💻 یادداشت"'))
        self.build()
        form, static_list = self.html("search").split('class="search-index-heading"', 1)
        self.assertIn("data-search-input disabled", form)
        self.assertIn('aria-describedby="page-search-status"', form)
        self.assertIn(f'href="{BASE}projects/one/"', static_list)
        self.assertIn(f'href="{BASE}notes/two/"', static_list)
        self.assertIn("&lt;b&gt;記録&lt;/b&gt; 👩🏽‍💻 یادداشت", static_list)
        self.assertNotIn("<b>記録</b>", static_list)

    def test_archive_numbers_and_adjacent_notes_share_the_same_order(self):
        self.add_record("projects", "unrelated", 2)
        for slug, day in (("last", 3), ("one", 1), ("other", 1), ("middle", 2)):
            self.add_record("notes", slug, day)
        self.build()
        rows = self.html("notes").split('<article class="record"')[1:]
        self.assertEqual(len(rows), 4)
        ordered = [row.split('href="', 1)[1].split('"', 1)[0] for row in reversed(rows)]
        self.assertEqual(ordered[-2:], [f"{BASE}notes/middle/", f"{BASE}notes/last/"])
        for i, url in enumerate(ordered):
            self.assertIn(f'data-figure="0{i + 1}"', rows[-i - 1])
            page = self.html(url.removeprefix(BASE).strip("/"))
            self.assertIn(f'data-note-position="{i}" data-note-count="4"', page)
            if i:
                self.assertIn(f'href="{ordered[i - 1]}" rel="prev"', page)
            if i + 1 < len(ordered):
                self.assertIn(f'href="{ordered[i + 1]}" rel="next"', page)

    def test_notes_filter_only_offers_topics_with_published_notes(self):
        self.add_record("projects", "sample", 1)
        self.add_record("notes", "backup", 2)
        self.build()
        self.assertNotIn('class="topic-picker"', self.html("notes"))
        self.add_record("projects", "sample", 1, 'tags = ["shared", "project-only"]')
        self.add_record("notes", "backup", 2, 'tags = ["shared"]')
        self.build()
        topics, rest = self.html("notes").split('<details class="topic-picker">', 1)[1].split("</details>", 1)
        self.assertIn(f'href="{BASE}tags/shared/#notes"', topics)
        self.assertNotIn("project-only", topics)
        self.assertEqual(topics.count("<span>1</span>"), 2)
        self.assertIn('class="record"', rest)


class Articles(Publishing):
    def test_project_without_headings_keeps_repository_but_skips_empty_outline(self):
        self.add_record("projects", "brief", 1, 'repository = "https://example.org/source"', "\n간단한 기록입니다.\n")
        self.build()
        html = self.html("projects/brief")
        cover = html.split('<header class="cover">', 1)[1].split("</header>", 1)[0]
        self.assertIn('href="https://example.org/source"', cover)
        self.assertIn('data-figure="01"', cover)
        self.assertNotIn('class="article-summary"', html)
        self.assertNotIn('class="toc"', html)
        self.assertIn("간단한 기록입니다.", html)

    def test_result_links_to_its_section_only_when_there_is_one(self):
        self.add_record("projects", "proven", 1, 'result = "오류를 찾았습니다."', "\n## 4. 검증 {#results}\n")
        self.add_record("projects", "claimed", 2, 'result = "오류를 찾았습니다."', "\n## 검증\n")
        self.build()
        outcome = '<p class="outcome">오류를 찾았습니다.'
        self.assertIn(f'{outcome} <a href="#results">검증 결과</a></p>', self.html("projects/proven"))
        self.assertIn(f"{outcome}</p>", self.html("projects/claimed"))

    def test_outline_preserves_article_order_and_section_links(self):
        self.add_record("notes", "procedure", 1, 'summary = "절차 요약"\nfigure = "7"\nfigureLabel = "반복한 횟수"',
                        "\n## 설정 {#setup}\n\n본문\n\n## 검증 {#verify}\n")
        self.build()
        cover, rest = self.html("notes/procedure").split('<div class="toc">', 1)
        outline, body = rest.split("</div>", 1)
        self.assertIn('aria-label="이 글의 순서"', outline)
        self.assertIn('data-figure="7"', cover)
        self.assertIn('<p class="figure-label">반복한 횟수</p>', cover)
        self.assertIn('<p class="article-summary">절차 요약</p>', cover)
        self.assertLess(outline.index('href="#setup"'), outline.index('href="#verify"'))
        self.assertLess(body.index('id="setup"'), body.index('id="verify"'))


if __name__ == "__main__":
    unittest.main()
