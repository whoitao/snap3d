package content

import (
	"encoding/json"
	"testing"
)

func TestPrimitiveGeometryDefaultsAndMetrics(t *testing.T) {
	geometry, bodyErr := ParseGeometry(map[string]any{"shape": "box", "params": map[string]any{}})
	if bodyErr != nil {
		t.Fatalf("box 校验失败: %v", bodyErr)
	}
	if geometry.Params["width"] != 1 || geometry.Params["height"] != 1 || geometry.Params["depth"] != 1 {
		t.Fatalf("box 默认值 = %v", geometry.Params)
	}
	bbox, anchors, metrics := computeAssetMeta(geometry, nil)
	var box struct {
		Min, Max, Size [3]float64
	}
	if err := json.Unmarshal(bbox, &box); err != nil {
		t.Fatal(err)
	}
	if box.Min != [3]float64{-0.5, -0.5, -0.5} || box.Max != [3]float64{0.5, 0.5, 0.5} || box.Size != [3]float64{1, 1, 1} {
		t.Fatalf("box bbox = %v", box)
	}
	var metric struct {
		Triangles, Nodes, Meshes int
	}
	_ = json.Unmarshal(metrics, &metric)
	if metric.Triangles != 12 || metric.Nodes != 1 || metric.Meshes != 1 {
		t.Fatalf("box metrics = %v", metric)
	}
	var anchorMap map[string][3]float64
	_ = json.Unmarshal(anchors, &anchorMap)
	if anchorMap["ground"] != [3]float64{0, -0.5, 0} || anchorMap["top"] != [3]float64{0, 0.5, 0} {
		t.Fatalf("box anchors = %v", anchorMap)
	}

	cylinder, bodyErr := ParseGeometry(map[string]any{"kind": "primitive", "shape": "cylinder", "params": map[string]any{}})
	if bodyErr != nil {
		t.Fatal(bodyErr)
	}
	_, _, metrics = computeAssetMeta(cylinder, nil)
	_ = json.Unmarshal(metrics, &metric)
	if metric.Triangles != 128 {
		t.Fatalf("cylinder triangles = %d, want 128", metric.Triangles)
	}

	cone, bodyErr := ParseGeometry(map[string]any{"kind": "primitive", "shape": "cone", "params": map[string]any{"radius": json.Number("1"), "height": json.Number("2"), "arcAngle": json.Number("90"), "radialSegments": json.Number("32")}})
	if bodyErr != nil {
		t.Fatal(bodyErr)
	}
	bbox, _, metrics = computeAssetMeta(cone, nil)
	if err := json.Unmarshal(bbox, &box); err != nil {
		t.Fatal(err)
	}
	if box.Min != [3]float64{-0.707107, -1, 0} || box.Max != [3]float64{0.707107, 1, 1} {
		t.Fatalf("扇形圆锥 bbox = %v", box)
	}
	_ = json.Unmarshal(metrics, &metric)
	if metric.Triangles != 66 {
		t.Fatalf("扇形圆锥 triangles = %d, want 66", metric.Triangles)
	}
}

func TestGeometryRejectsUnknownAndInvalidKind(t *testing.T) {
	if _, err := ParseGeometry(map[string]any{"shape": "box", "params": map[string]any{}, "unexpected": true}); err == nil {
		t.Fatal("未知 geometry 字段未拒绝")
	}
	if _, err := ParseGeometry(map[string]any{"kind": "procedural", "shape": "box"}); err == nil {
		t.Fatal("procedural kind 接受 primitive shape")
	}
	if _, err := ParseGeometry(map[string]any{"shape": "sphere", "params": map[string]any{"radius": 0}}); err == nil {
		t.Fatal("非法半径未拒绝")
	}
}

func TestCompositeGeometryRules(t *testing.T) {
	_, err := ParseGeometry(map[string]any{"kind": "composite", "nodes": []any{
		map[string]any{"id": "root", "name": "根", "type": "group"},
		map[string]any{"id": "mesh", "name": "盒子", "type": "mesh", "parentId": "root", "geometry": map[string]any{"shape": "box"}},
	}})
	if err != nil {
		t.Fatalf("合法组合素材 = %v", err)
	}
	if _, err := ParseGeometry(map[string]any{"kind": "composite", "nodes": []any{
		map[string]any{"id": "a", "name": "A", "type": "group", "parentId": "b"},
		map[string]any{"id": "b", "name": "B", "type": "group", "parentId": "a"},
	}}); err == nil {
		t.Fatal("组合素材循环未拒绝")
	}
	if _, err := ParseGeometry(map[string]any{"kind": "composite", "nodes": []any{
		map[string]any{"id": "mesh", "name": "缺几何", "type": "mesh"},
	}}); err == nil {
		t.Fatal("mesh 缺少 geometry 未拒绝")
	}
}

func TestFastenerValidationAndPlan(t *testing.T) {
	geometry, err := ParseGeometry(map[string]any{
		"kind": "procedural", "shape": "threadedFastener", "partType": "bolt", "headType": "hex",
		"params": map[string]any{"diameter": json.Number("8"), "pitch": json.Number("1.25"), "length": json.Number("30"), "threadLength": json.Number("22"), "radialSegments": json.Number("24"), "segmentsPerTurn": json.Number("8")},
	})
	if err != nil {
		t.Fatal(err)
	}
	if issue := validateFastenerGeometry(geometry, "mm"); issue != nil {
		t.Fatalf("M8 合法紧固件 = %v", issue)
	}
	plan := fastenerPlanFromGeometry(geometry)
	if plan.triangles <= 0 || plan.dimensions.maxRadius <= 4 || plan.dimensions.totalHeight != 35.3 {
		t.Fatalf("M8 plan = %+v", plan)
	}
	if issue := validateFastenerGeometry(geometry, "cm"); issue == nil || issue.Field != "diameter" {
		t.Fatalf("80mm 直径应拒绝: %v", issue)
	}
	bbox, anchors, metrics := computeAssetMeta(geometry, nil)
	if len(bbox) == 0 || len(anchors) == 0 || len(metrics) == 0 {
		t.Fatal("紧固件指标为空")
	}
	var anchorMap map[string]json.RawMessage
	_ = json.Unmarshal(anchors, &anchorMap)
	for _, key := range []string{"head", "tip", "axis"} {
		if _, ok := anchorMap[key]; !ok {
			t.Fatalf("紧固件缺少锚点 %s", key)
		}
	}
}

func TestTranslationAndJobBodyValidation(t *testing.T) {
	if _, err := ParseBatchTranslations(map[string]any{"translations": []any{map[string]any{"locale": "en-US", "name": "Chair"}}}); err != nil {
		t.Fatalf("批量翻译 = %v", err)
	}
	if _, err := ParseBatchTranslations(map[string]any{"items": []any{}}); err == nil {
		t.Fatal("错误批量字段未拒绝")
	}
	if _, err := ParseCreateThumbnailJobs(map[string]any{"entityType": "asset_preset", "ids": []any{"00000000-0000-4000-8000-000000000001"}}); err != nil {
		t.Fatalf("缩略图任务 = %v", err)
	}
	if _, err := ParseThumbnailJobPatch(map[string]any{"status": "failed", "error": nil}); err != nil {
		t.Fatalf("失败任务 = %v", err)
	}
}
