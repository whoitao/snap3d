package projects

import (
	"encoding/base64"
	"encoding/json"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestProjectSummaryShareURLShape(t *testing.T) {
	draft, err := json.Marshal(ProjectSummary{ID: "p1"})
	if err != nil || string(draft) == "" {
		t.Fatal(err)
	}
	var fields map[string]any
	_ = json.Unmarshal(draft, &fields)
	if _, exists := fields["shareUrl"]; exists {
		t.Fatalf("草稿不应返回 shareUrl: %s", draft)
	}
	published, _ := json.Marshal(ProjectSummary{ID: "p1", ShareURL: (*string)(nil)})
	_ = json.Unmarshal(published, &fields)
	if value, exists := fields["shareUrl"]; !exists || value != nil {
		t.Fatalf("无有效分享的发布项目应显式返回 null: %s", published)
	}
	linked, _ := json.Marshal(ProjectSummary{ShareURL: "/share/token"})
	_ = json.Unmarshal(linked, &fields)
	if fields["shareUrl"] != "/share/token" {
		t.Fatalf("分享 URL = %s", linked)
	}
}

func TestReadIfMatchCompatibility(t *testing.T) {
	for _, item := range []struct {
		header string
		value  int
		ok     bool
	}{{"2", 2, true}, {`W/"2"`, 2, true}, {`"3"`, 3, true}, {"", 0, false}, {"0", 0, false}, {"abc", 0, false}} {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest("PATCH", "/", nil)
		c.Request.Header.Set("If-Match", item.header)
		value, ok := readIfMatch(c)
		if value != item.value || ok != item.ok {
			t.Fatalf("If-Match %q = %d,%v", item.header, value, ok)
		}
	}
}

func TestCatastrophicShrinkThresholds(t *testing.T) {
	for _, item := range []struct {
		existing, incoming int
		blocked            bool
	}{{49, 0, false}, {50, 19, true}, {50, 20, false}, {100, 19, true}, {100, 20, false}, {1000, 99, true}, {1000, 100, false}} {
		if got := catastrophicShrink(item.existing, item.incoming); got != item.blocked {
			t.Fatalf("shrink(%d,%d) = %v", item.existing, item.incoming, got)
		}
	}
}

func TestStrictProjectAndTemplateQueries(t *testing.T) {
	if _, err := parseProjectListQuery(url.Values{"unknown": {"1"}}); err == nil {
		t.Fatal("项目列表接受未知查询参数")
	}
	if _, err := parseAdminProjectQuery(url.Values{"locale": {"en-US"}}); err == nil {
		t.Fatal("Admin 项目列表应保持 admin.ts 对 locale 的严格拒绝")
	}
	query, err := parseTemplateQuery(url.Values{"locale": {"en-US"}, "limit": {"50"}})
	if err != nil || query.Locale != "en-US" || query.Limit != 50 || query.Status != "all" {
		t.Fatalf("模板查询 = %+v, %v", query, err)
	}
}

func TestThumbnailDataURLMagicAndSize(t *testing.T) {
	png := base64.StdEncoding.EncodeToString([]byte{0x89, 0x50, 0x4e, 0x47, 1})
	data, mime, err := decodeThumbnail("data:image/png;base64," + png)
	if err != nil || len(data) != 5 || mime != "image/png" {
		t.Fatalf("PNG = %v, %s, %v", data, mime, err)
	}
	if _, _, err := decodeThumbnail("data:image/jpeg;base64," + png); err == nil {
		t.Fatal("声明 JPEG 的 PNG 内容被接受")
	}
}
