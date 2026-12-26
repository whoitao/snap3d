package model

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"math"
	"reflect"
	"strings"
	"testing"
)

func baseDocument(overrides ...map[string]any) map[string]any {
	document := map[string]any{"asset": map[string]any{"version": "2.0"}}
	if len(overrides) > 0 {
		for key, value := range overrides[0] {
			document[key] = value
		}
	}
	return document
}

func gltfBytes(t *testing.T, document any) []byte {
	t.Helper()
	data, err := json.Marshal(document)
	if err != nil {
		t.Fatalf("marshal glTF: %v", err)
	}
	return data
}

func glbBytes(t *testing.T, document any) []byte {
	t.Helper()
	jsonBytes := gltfBytes(t, document)
	chunkLength := len(jsonBytes) + (4-len(jsonBytes)%4)%4
	data := make([]byte, 12+8+chunkLength)
	binary.LittleEndian.PutUint32(data[0:4], 0x46546c67)
	binary.LittleEndian.PutUint32(data[4:8], 2)
	binary.LittleEndian.PutUint32(data[8:12], uint32(len(data)))
	binary.LittleEndian.PutUint32(data[12:16], uint32(chunkLength))
	binary.LittleEndian.PutUint32(data[16:20], 0x4e4f534a)
	copy(data[20:], jsonBytes)
	for index := 20 + len(jsonBytes); index < len(data); index++ {
		data[index] = 0x20
	}
	return data
}

func requireErrorCode(t *testing.T, err error, code ErrorCode) *ValidationError {
	t.Helper()
	if err == nil {
		t.Fatalf("expected ValidationError(%s), got nil", code)
	}
	var validation *ValidationError
	if !errors.As(err, &validation) {
		t.Fatalf("error type = %T, want *ValidationError", err)
	}
	if validation.Code != code {
		t.Fatalf("error code = %q, want %q (message: %s)", validation.Code, code, validation.Message)
	}
	if validation.Message == "" {
		t.Fatal("validation error message is empty")
	}
	return validation
}

func TestDetectFormat(t *testing.T) {
	tests := []struct {
		filename string
		mime     string
		want     Format
	}{
		{filename: " chair.GLB ", mime: "model/stl", want: FormatGLB},
		{filename: "scene.gltf", want: FormatGLTF},
		{filename: "part.obj", want: FormatOBJ},
		{filename: "part.stl", want: FormatSTL},
		{mime: "model/gltf-binary", want: FormatGLB},
		{mime: " model/gltf+json ", want: FormatGLTF},
		{mime: "application/json", want: FormatGLTF},
		{mime: "model/stl", want: FormatSTL},
		{filename: "notes.txt", mime: "text/plain", want: FormatOBJ},
		{filename: "notes.txt", want: ""},
		{mime: "application/octet-stream", want: ""},
	}
	for _, test := range tests {
		if got := DetectFormat(test.filename, test.mime); got != test.want {
			t.Errorf("DetectFormat(%q, %q) = %q, want %q", test.filename, test.mime, got, test.want)
		}
	}
}

func TestInspectOBJ(t *testing.T) {
	obj := strings.Join([]string{
		"o Chair",
		"v 0 0 0",
		"v 1 0 0",
		"v 0 1 0",
		"v 1 1 0",
		"f 1 2 3",
		"f 2 4 3 1",
		"g Legs",
	}, "\n")
	info, err := InspectBytes([]byte(obj), FormatOBJ)
	if err != nil {
		t.Fatalf("InspectBytes(OBJ): %v", err)
	}
	want := FileInfo{TriangleCount: 3, VertexCount: 4, MeshCount: 2}
	if info != want {
		t.Fatalf("OBJ info = %+v, want %+v", info, want)
	}

	minimal := "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3"
	info, err = InspectBytes([]byte(minimal), FormatOBJ)
	if err != nil {
		t.Fatalf("InspectBytes(minimal OBJ): %v", err)
	}
	if info.MeshCount != 1 || info.TriangleCount != 1 || info.VertexCount != 3 {
		t.Fatalf("minimal OBJ info = %+v", info)
	}

	_, err = InspectBytes([]byte("v 0 0 0"), FormatOBJ)
	requireErrorCode(t, err, CodeDamaged)
	_, err = InspectBytes([]byte("f 1 2 3"), FormatOBJ)
	requireErrorCode(t, err, CodeDamaged)
}

func TestInspectSTL(t *testing.T) {
	t.Run("binary", func(t *testing.T) {
		const count = 3
		data := make([]byte, 84+count*50)
		binary.LittleEndian.PutUint32(data[80:84], count)
		info, err := InspectBytes(data, FormatSTL)
		if err != nil {
			t.Fatalf("InspectBytes(binary STL): %v", err)
		}
		want := FileInfo{TriangleCount: count, VertexCount: count * 3, MeshCount: 1}
		if info != want {
			t.Fatalf("binary STL info = %+v, want %+v", info, want)
		}
	})

	t.Run("ASCII", func(t *testing.T) {
		stl := "solid part\n" + strings.Repeat("facet normal 0 0 1\nouter loop\nendloop\nendfacet\n", 2) + "endsolid part"
		info, err := InspectBytes([]byte(stl), FormatSTL)
		if err != nil {
			t.Fatalf("InspectBytes(ASCII STL): %v", err)
		}
		want := FileInfo{TriangleCount: 2, VertexCount: 6, MeshCount: 1}
		if info != want {
			t.Fatalf("ASCII STL info = %+v, want %+v", info, want)
		}
	})

	_, err := InspectBytes([]byte("solid"), FormatSTL)
	requireErrorCode(t, err, CodeDamaged)
	_, err = InspectBytes([]byte("solid empty model"), FormatSTL)
	requireErrorCode(t, err, CodeDamaged)
	_, err = InspectBytes([]byte("not an STL file"), FormatSTL)
	requireErrorCode(t, err, CodeDamaged)
}

func TestInspectGLBStatistics(t *testing.T) {
	document := baseDocument(map[string]any{
		"accessors": []any{
			map[string]any{"count": 12, "type": "SCALAR"},
			map[string]any{"count": 8, "type": "VEC3"},
		},
		"meshes": []any{map[string]any{
			"primitives": []any{
				map[string]any{"indices": 0, "attributes": map[string]any{"POSITION": 1}},
				map[string]any{"mode": 0, "attributes": map[string]any{"POSITION": 1}},
			},
		}},
	})
	info, err := InspectBytes(glbBytes(t, document), FormatGLB)
	if err != nil {
		t.Fatalf("InspectBytes(GLB): %v", err)
	}
	want := FileInfo{TriangleCount: 4, VertexCount: 8, MeshCount: 1}
	if info != want {
		t.Fatalf("GLB info = %+v, want %+v", info, want)
	}
}

func TestInspectGLBDamage(t *testing.T) {
	valid := glbBytes(t, baseDocument())
	tests := []struct {
		name   string
		mutate func([]byte) []byte
	}{
		{name: "empty", mutate: func([]byte) []byte { return nil }},
		{name: "short", mutate: func([]byte) []byte { return []byte("not-a-glb") }},
		{name: "magic", mutate: func(data []byte) []byte { data[0] = 0; return data }},
		{name: "version", mutate: func(data []byte) []byte {
			binary.LittleEndian.PutUint32(data[4:8], 1)
			return data
		}},
		{name: "total length", mutate: func(data []byte) []byte {
			binary.LittleEndian.PutUint32(data[8:12], uint32(len(data)+1))
			return data
		}},
		{name: "JSON chunk", mutate: func(data []byte) []byte {
			binary.LittleEndian.PutUint32(data[16:20], 0)
			return data
		}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			data := append([]byte(nil), valid...)
			_, err := InspectBytes(test.mutate(data), FormatGLB)
			requireErrorCode(t, err, CodeDamaged)
		})
	}
}

func TestInspectGLTFRejections(t *testing.T) {
	tests := []struct {
		name     string
		document any
		code     ErrorCode
	}{
		{name: "not an object", document: "bad", code: CodeDamaged},
		{name: "missing version", document: map[string]any{}, code: CodeDamaged},
		{name: "Draco", document: baseDocument(map[string]any{
			"extensionsRequired": []any{"KHR_draco_mesh_compression"},
		}), code: CodeDraco},
		{name: "Meshopt", document: baseDocument(map[string]any{
			"extensionsRequired": []any{"EXT_meshopt_compression"},
		}), code: CodeMeshopt},
		{name: "KTX2", document: baseDocument(map[string]any{
			"extensionsRequired": []any{"KHR_texture_basisu"},
		}), code: CodeKTX2},
		{name: "external buffer", document: baseDocument(map[string]any{
			"buffers": []any{map[string]any{"uri": "model.bin", "byteLength": 12}},
		}), code: CodeExternalResource},
		{name: "external image", document: baseDocument(map[string]any{
			"images": []any{map[string]any{"uri": "textures/color.png"}},
		}), code: CodeExternalResource},
		{name: "animations", document: baseDocument(map[string]any{
			"animations": []any{map[string]any{}},
		}), code: CodeAnimations},
		{name: "skinning", document: baseDocument(map[string]any{
			"skins": []any{map[string]any{}},
		}), code: CodeSkinning},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			_, err := InspectBytes(gltfBytes(t, test.document), FormatGLTF)
			requireErrorCode(t, err, test.code)
		})
	}

	_, err := InspectBytes([]byte("{"), FormatGLTF)
	requireErrorCode(t, err, CodeDamaged)
	_, err = InspectBytes([]byte("v 0 0 0"), Format("unknown"))
	requireErrorCode(t, err, CodeFormat)
}

func TestInspectGLTFAllowsEmbeddedResources(t *testing.T) {
	document := baseDocument(map[string]any{
		"extensionsUsed": []any{"KHR_draco_mesh_compression"},
		"buffers": []any{map[string]any{
			"uri":        "data:application/octet-stream;base64,AAAA",
			"byteLength": 3,
		}},
		"images": []any{map[string]any{"uri": "data:image/png;base64,AAAA"}},
	})
	info, err := InspectBytes(gltfBytes(t, document), FormatGLTF)
	if err != nil {
		t.Fatalf("InspectBytes(embedded glTF): %v", err)
	}
	if info != (FileInfo{}) {
		t.Fatalf("embedded glTF info = %+v, want zero statistics", info)
	}
}

func TestInspectTriangleLimit(t *testing.T) {
	document := func(triangles int) map[string]any {
		return baseDocument(map[string]any{
			"accessors": []any{map[string]any{"count": triangles * 3, "type": "SCALAR"}},
			"meshes": []any{map[string]any{
				"primitives": []any{map[string]any{"indices": 0}},
			}},
		})
	}
	info, err := InspectBytes(glbBytes(t, document(MaxTriangles)), FormatGLB)
	if err != nil {
		t.Fatalf("triangle limit boundary rejected: %v", err)
	}
	if info.TriangleCount != MaxTriangles {
		t.Fatalf("triangle count = %d, want %d", info.TriangleCount, MaxTriangles)
	}

	_, err = InspectBytes(glbBytes(t, document(MaxTriangles+1)), FormatGLB)
	validation := requireErrorCode(t, err, CodeTriangles)
	wantMessage := "模型三角面 150001 超过上限 150000"
	if validation.Message != wantMessage {
		t.Fatalf("triangle error message = %q, want %q", validation.Message, wantMessage)
	}
}

func TestInspectManifestTransformsAndMeshKeys(t *testing.T) {
	document := baseDocument(map[string]any{
		"accessors": []any{
			map[string]any{"count": 3, "type": "SCALAR"},
			map[string]any{"count": 3, "type": "VEC3"},
		},
		"meshes": []any{map[string]any{
			"name": " Part A ",
			"primitives": []any{map[string]any{
				"indices": 0, "attributes": map[string]any{"POSITION": 1},
			}},
		}},
		"nodes": []any{
			map[string]any{"translation": []any{1, 2, 3}, "children": []any{1}},
			map[string]any{
				"name": "Child", "mesh": 0, "translation": []any{1, 0, 0},
				"rotation": []any{0, 0, math.Sqrt(0.5), math.Sqrt(0.5)},
				"scale":    []any{2, 3, 4},
			},
			map[string]any{"name": "Orphan", "mesh": 0, "translation": []any{4, 5, 6}},
		},
		"scenes": []any{map[string]any{"nodes": []any{0}}},
		"scene":  0,
	})

	for _, format := range []Format{FormatGLTF, FormatGLB} {
		t.Run(string(format), func(t *testing.T) {
			data := gltfBytes(t, document)
			if format == FormatGLB {
				data = glbBytes(t, document)
			}
			manifest, err := InspectManifest(data, format)
			if err != nil {
				t.Fatalf("InspectManifest: %v", err)
			}
			if manifest.Format != format || manifest.TriangleCount != 1 || manifest.VertexCount != 3 || manifest.MeshCount != 1 {
				t.Fatalf("manifest summary = %+v", manifest)
			}
			if len(manifest.Nodes) != 2 {
				t.Fatalf("manifest node count = %d, want 2", len(manifest.Nodes))
			}

			child := manifest.Nodes[0]
			if child.MeshKey != "Part_A" || child.Name != "Part A" || child.TriangleCount != 1 {
				t.Fatalf("child mesh identity = %+v", child)
			}
			if child.Position != ([3]float64{2, 2, 3}) {
				t.Fatalf("child position = %v", child.Position)
			}
			wantScale := [3]float64{2, 3, 4}
			for index := range wantScale {
				if math.Abs(child.Scale[index]-wantScale[index]) > 1e-12 {
					t.Fatalf("child scale = %v, want %v", child.Scale, wantScale)
				}
			}
			wantRotation := [4]float64{0, 0, -math.Sqrt(0.5), math.Sqrt(0.5)}
			for index := range wantRotation {
				if math.Abs(child.Rotation[index]-wantRotation[index]) > 1e-12 {
					t.Fatalf("child rotation = %v, want %v", child.Rotation, wantRotation)
				}
			}

			orphan := manifest.Nodes[1]
			if orphan.MeshKey != "Part_A#2" || orphan.Position != ([3]float64{4, 5, 6}) {
				t.Fatalf("orphan node = %+v", orphan)
			}
			if orphan.Rotation != ([4]float64{0, 0, 0, 1}) || orphan.Scale != ([3]float64{1, 1, 1}) {
				t.Fatalf("orphan transform = %+v", orphan)
			}
		})
	}
}

func TestInspectManifestMatrixAndMultiplePrimitives(t *testing.T) {
	matrix := []any{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 7, 8, 9, 1}
	document := baseDocument(map[string]any{
		"accessors": []any{
			map[string]any{"count": 6, "type": "SCALAR"},
			map[string]any{"count": 6, "type": "VEC3"},
		},
		"meshes": []any{map[string]any{
			"name": "Part A",
			"primitives": []any{
				map[string]any{"indices": 0, "attributes": map[string]any{"POSITION": 1}},
				map[string]any{"mode": 0, "attributes": map[string]any{"POSITION": 1}},
			},
		}},
		"nodes": []any{map[string]any{"mesh": 0, "matrix": matrix}},
	})
	manifest, err := InspectManifest(gltfBytes(t, document), FormatGLTF)
	if err != nil {
		t.Fatalf("InspectManifest: %v", err)
	}
	if manifest.TriangleCount != 2 || manifest.VertexCount != 6 || len(manifest.Nodes) != 2 {
		t.Fatalf("manifest = %+v", manifest)
	}
	wantKeys := []string{"Part_A_0", "Part_A_1"}
	wantNames := []string{"Part A_0", "Part A_1"}
	wantTriangles := []int{2, 0}
	for index, node := range manifest.Nodes {
		if node.MeshKey != wantKeys[index] || node.Name != wantNames[index] || node.TriangleCount != wantTriangles[index] {
			t.Errorf("node %d = %+v", index, node)
		}
		if node.Position != ([3]float64{7, 8, 9}) {
			t.Errorf("node %d position = %v", index, node.Position)
		}
	}
}

func TestInspectManifestFallbackAndJSON(t *testing.T) {
	obj := "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3"
	manifest, err := InspectManifest([]byte(obj), FormatOBJ)
	if err != nil {
		t.Fatalf("InspectManifest(OBJ): %v", err)
	}
	wantNodes := []MeshNodeInfo{{
		MeshKey: "mesh_1", Name: "OBJ", Position: [3]float64{},
		Rotation: [4]float64{0, 0, 0, 1}, Scale: [3]float64{1, 1, 1}, TriangleCount: 1,
	}}
	if !reflect.DeepEqual(manifest.Nodes, wantNodes) {
		t.Fatalf("fallback nodes = %+v, want %+v", manifest.Nodes, wantNodes)
	}

	data, err := json.Marshal(manifest)
	if err != nil {
		t.Fatalf("marshal manifest: %v", err)
	}
	wantJSON := `{"format":"obj","triangleCount":1,"vertexCount":3,"meshCount":1,"nodes":[{"meshKey":"mesh_1","name":"OBJ","position":[0,0,0],"rotation":[0,0,0,1],"scale":[1,1,1],"triangleCount":1}]}`
	if string(data) != wantJSON {
		t.Fatalf("manifest JSON = %s, want %s", data, wantJSON)
	}
}
