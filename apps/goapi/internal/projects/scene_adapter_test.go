package projects

import (
	"encoding/json"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

// packages/scene 的 CLIENT_CAPABILITIES_HEADER 实际发送的小写头名。
const clientCapabilitiesHeaderFromWeb = "x-snap3d-capabilities"

// 含能力字段的场景：客户端声明了对应能力就应放行；未声明则 40906。
// 用客户端真实头名构造请求，确保 Go 侧读取的头名与前端一致。
func TestCheckSceneCapabilitiesReadsClientHeader(t *testing.T) {
	gin.SetMode(gin.TestMode)
	scene := json.RawMessage(`{"nodes":[{"type":"mesh","modifiers":[{"type":"bevel"}],"geometry":{"kind":"custom"}}],"materials":{"mat_a":{"projection":"box"}}}`)

	newContext := func(header string) *gin.Context {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		req := httptest.NewRequest("PUT", "/v1/projects/p1", nil)
		if header != "" {
			req.Header.Set(clientCapabilitiesHeaderFromWeb, header)
		}
		c.Request = req
		return c
	}

	if result := checkSceneCapabilities(newContext("modifiers,uvProjection,meshEdit"), scene); result != nil {
		t.Fatalf("已声明能力仍被拒绝（头名不匹配？）: %+v", result)
	}
	if result := checkSceneCapabilities(newContext(""), scene); result == nil || result.Code != 40906 {
		t.Fatalf("未声明能力应返回 40906，实际 = %+v", result)
	}
}
