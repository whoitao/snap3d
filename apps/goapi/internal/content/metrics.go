package content

import (
	"encoding/json"
	"math"
	"sort"
	"strings"
)

type Vec3 [3]float64

type affine struct {
	m [9]float64
	t Vec3
}

var identityAffine = affine{m: [9]float64{1, 0, 0, 0, 1, 0, 0, 0, 1}, t: Vec3{0, 0, 0}}

func round6(value float64) float64 {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return 0
	}
	rounded := math.Round(value*1e6) / 1e6
	if rounded == 0 {
		return 0
	}
	return rounded
}

func roundVec(value Vec3) Vec3 {
	return Vec3{round6(value[0]), round6(value[1]), round6(value[2])}
}

func quaternionMatrix(rotation [4]float64) [9]float64 {
	x, y, z, w := rotation[0], rotation[1], rotation[2], rotation[3]
	xx, yy, zz := x*x, y*y, z*z
	xy, xz, yz := x*y, x*z, y*z
	wx, wy, wz := w*x, w*y, w*z
	return [9]float64{
		1 - 2*(yy+zz), 2 * (xy - wz), 2 * (xz + wy),
		2 * (xy + wz), 1 - 2*(xx+zz), 2 * (yz - wx),
		2 * (xz - wy), 2 * (yz + wx), 1 - 2*(xx+yy),
	}
}

func localMatrix(node *Node) affine {
	r := quaternionMatrix(node.Transform.Rotation)
	sx, sy, sz := node.Transform.Scale[0], node.Transform.Scale[1], node.Transform.Scale[2]
	return affine{
		m: [9]float64{
			r[0] * sx, r[1] * sy, r[2] * sz,
			r[3] * sx, r[4] * sy, r[5] * sz,
			r[6] * sx, r[7] * sy, r[8] * sz,
		},
		t: node.Transform.Position,
	}
}

func multiplyAffine(parent, child affine) affine {
	a := parent.m
	b := child.m
	m := [9]float64{
		a[0]*b[0] + a[1]*b[3] + a[2]*b[6], a[0]*b[1] + a[1]*b[4] + a[2]*b[7], a[0]*b[2] + a[1]*b[5] + a[2]*b[8],
		a[3]*b[0] + a[4]*b[3] + a[5]*b[6], a[3]*b[1] + a[4]*b[4] + a[5]*b[7], a[3]*b[2] + a[4]*b[5] + a[5]*b[8],
		a[6]*b[0] + a[7]*b[3] + a[8]*b[6], a[6]*b[1] + a[7]*b[4] + a[8]*b[7], a[6]*b[2] + a[7]*b[5] + a[8]*b[8],
	}
	t := Vec3{
		a[0]*child.t[0] + a[1]*child.t[1] + a[2]*child.t[2] + parent.t[0],
		a[3]*child.t[0] + a[4]*child.t[1] + a[5]*child.t[2] + parent.t[1],
		a[6]*child.t[0] + a[7]*child.t[1] + a[8]*child.t[2] + parent.t[2],
	}
	return affine{m: m, t: t}
}

type bboxAccumulator struct {
	min Vec3
	max Vec3
}

func support(geometry *Geometry, d Vec3) float64 {
	if geometry.Kind == "procedural" {
		return proceduralSupport(geometry, d)
	}
	p := geometry.Params
	dx, dy, dz := d[0], d[1], d[2]
	length := math.Hypot(math.Hypot(dx, dy), dz)
	planar := math.Hypot(dx, dz)
	switch geometry.Shape {
	case "box":
		return p["width"]/2*math.Abs(dx) + p["height"]/2*math.Abs(dy) + p["depth"]/2*math.Abs(dz)
	case "roundedBox":
		hx, hy, hz := p["width"]/2, p["height"]/2, p["depth"]/2
		r := math.Min(p["radius"], math.Min(hx, math.Min(hy, hz)))
		return math.Max(hx-r, 0)*math.Abs(dx) + math.Max(hy-r, 0)*math.Abs(dy) + math.Max(hz-r, 0)*math.Abs(dz) + r*length
	case "wedge":
		hx, hy, hz := p["width"]/2, p["height"]/2, p["depth"]/2
		return math.Max(math.Max(hx*dx-hy*dy, -hx*dx-hy*dy), hy*dy) + hz*math.Abs(dz)
	case "sphere":
		return p["radius"] * length
	case "plane":
		return p["width"]/2*math.Abs(dx) + p["height"]/2*math.Abs(dy)
	case "cylinder":
		r := math.Max(math.Abs(p["radiusTop"]), math.Abs(p["radiusBottom"]))
		return p["height"]/2*math.Abs(dy) + r*planar
	case "cone":
		radius, height := p["radius"], p["height"]
		arc := math.Min(360, math.Max(15, p["arcAngle"]))
		alpha := math.Atan2(dx, dz)
		half := arc * math.Pi / 360
		clamped := math.Max(-half, math.Min(half, alpha))
		radial := planar * math.Cos(clamped-alpha)
		return math.Max(height/2*dy, -height/2*dy+radius*radial)
	case "capsule":
		return p["length"]/2*math.Abs(dy) + p["radius"]*length
	case "torus":
		return p["radius"]*math.Hypot(dx, dy) + p["tube"]*length
	case "trapezoidWall":
		width, height := p["width"], p["height"]
		left, right := trapezoidInsets(width, p["leftAngle"], p["rightAngle"], height)
		hx, hy, hz := width/2, height/2, p["depth"]/2
		topLeft := -hx + left
		topRight := hx - right
		return math.Max(math.Max(hx*dx-hy*dy, -hx*dx-hy*dy), math.Max(topLeft*dx+hy*dy, topRight*dx+hy*dy)) + hz*math.Abs(dz)
	case "cylinderWall":
		radius, height, thickness := p["radius"], p["height"], p["thickness"]
		arc := math.Min(360, math.Max(15, p["arcAngle"]))
		alpha := math.Atan2(dx, dz)
		half := arc * math.Pi / 360
		clamped := math.Max(-half, math.Min(half, alpha))
		radial := planar * math.Cos(clamped-alpha)
		outer := radius + thickness/2
		inner := math.Max(0, radius-thickness/2)
		if radial >= 0 {
			return outer*radial + height/2*math.Abs(dy)
		}
		return inner*radial + height/2*math.Abs(dy)
	case "dome":
		radius, height := p["radius"], p["height"]
		arc := math.Min(360, math.Max(15, p["arcAngle"]))
		alpha := math.Atan2(dx, dz)
		half := arc * math.Pi / 360
		clamped := math.Max(-half, math.Min(half, alpha))
		planarPart := planar * math.Cos(clamped-alpha)
		if dy <= 0 {
			return radius * planarPart
		}
		return math.Hypot(radius*planarPart, height*dy)
	}
	return 0
}

func trapezoidInsets(width, leftAngle, rightAngle, height float64) (float64, float64) {
	insetOf := func(angle float64) float64 {
		radians := math.Max(1, math.Min(179, angle)) * math.Pi / 180
		tangent := math.Tan(radians)
		if math.Abs(tangent) < 1e-9 {
			return 0
		}
		return height / tangent
	}
	left := insetOf(leftAngle)
	right := insetOf(rightAngle)
	total := left + right
	limit := width * 0.999
	if total > limit && total > 0 {
		scale := limit / total
		left *= scale
		right *= scale
	}
	return left, right
}

func proceduralSupport(geometry *Geometry, d Vec3) float64 {
	p := geometry.Params
	switch geometry.Shape {
	case "threadedFastener":
		plan := fastenerPlanFromGeometry(geometry)
		return plan.dimensions.maxRadius*math.Hypot(d[0], d[2]) + (plan.dimensions.totalHeight/2)*math.Abs(d[1])
	case "involuteGear":
		plan := planInvoluteGear(p)
		return plan.tipRadius*math.Hypot(d[0], d[2]) + (plan.faceWidth/2)*math.Abs(d[1])
	case "rack":
		plan := planRack(p)
		return (plan.length/2)*math.Abs(d[0]) + (plan.height/2)*math.Abs(d[1]) + (plan.faceWidth/2)*math.Abs(d[2])
	case "sprocket":
		plan := planSprocket(p)
		return plan.tipRadius*math.Hypot(d[0], d[2]) + (plan.thickness/2)*math.Abs(d[1])
	case "shaft":
		plan := planShaft(p)
		return (plan.diameter/2)*math.Hypot(d[0], d[2]) + (plan.length/2)*math.Abs(d[1])
	case "extrusionProfile":
		plan := planExtrusion(p, geometry.Series)
		return (plan.spec.size/2)*(math.Abs(d[0])+math.Abs(d[2])) + (plan.length/2)*math.Abs(d[1])
	case "bearing":
		plan := planBearing(p)
		return plan.outerRadius*math.Hypot(d[0], d[2]) + (plan.width/2)*math.Abs(d[1])
	case "wall":
		return p["width"]/2*math.Abs(d[0]) + p["height"]/2*math.Abs(d[1]) + p["thickness"]/2*math.Abs(d[2])
	}
	height := p["height"]
	radiusLike := p["radius"]
	if geometry.Shape == "hyperbolicParaboloid" {
		radiusLike = math.Max(p["width"], p["depth"]) / 2
	}
	return radiusLike*math.Hypot(d[0], d[2]) + (height/2)*math.Abs(d[1])
}

func expandByGeometry(box *bboxAccumulator, geometry *Geometry, world affine) *bboxAccumulator {
	axes := [3]Vec3{
		{world.m[0], world.m[1], world.m[2]},
		{world.m[3], world.m[4], world.m[5]},
		{world.m[6], world.m[7], world.m[8]},
	}
	next := box
	if next == nil {
		next = &bboxAccumulator{
			min: Vec3{math.Inf(1), math.Inf(1), math.Inf(1)},
			max: Vec3{math.Inf(-1), math.Inf(-1), math.Inf(-1)},
		}
	}
	for axis := 0; axis < 3; axis++ {
		row := axes[axis]
		maximum := support(geometry, row)
		minimum := -support(geometry, Vec3{-row[0], -row[1], -row[2]})
		next.max[axis] = math.Max(next.max[axis], round6(world.t[axis]+maximum))
		next.min[axis] = math.Min(next.min[axis], round6(world.t[axis]+minimum))
	}
	return next
}

type bboxView struct {
	Min    Vec3 `json:"min"`
	Max    Vec3 `json:"max"`
	Size   Vec3 `json:"size"`
	Center Vec3 `json:"center"`
}

func toBBox(box *bboxAccumulator) bboxView {
	if box == nil {
		return bboxView{Min: Vec3{}, Max: Vec3{}, Size: Vec3{}, Center: Vec3{}}
	}
	minimum := roundVec(box.min)
	maximum := roundVec(box.max)
	size := Vec3{round6(maximum[0] - minimum[0]), round6(maximum[1] - minimum[1]), round6(maximum[2] - minimum[2])}
	center := Vec3{
		round6((minimum[0] + maximum[0]) / 2),
		round6((minimum[1] + maximum[1]) / 2),
		round6((minimum[2] + maximum[2]) / 2),
	}
	return bboxView{Min: minimum, Max: maximum, Size: size, Center: center}
}

func anchorsFor(box bboxView) map[string]Vec3 {
	return map[string]Vec3{
		"center": box.Center,
		"ground": {box.Center[0], box.Min[1], box.Center[2]},
		"top":    {box.Center[0], box.Max[1], box.Center[2]},
		"front":  {box.Center[0], box.Center[1], box.Max[2]},
		"back":   {box.Center[0], box.Center[1], box.Min[2]},
		"left":   {box.Min[0], box.Center[1], box.Center[2]},
		"right":  {box.Max[0], box.Center[1], box.Center[2]},
	}
}

type metricsView struct {
	Nodes         int  `json:"nodes"`
	Groups        int  `json:"groups"`
	Meshes        int  `json:"meshes"`
	Triangles     int  `json:"triangles"`
	Materials     int  `json:"materials"`
	Textures      int  `json:"textures"`
	PendingModels *int `json:"pendingModels,omitempty"`
}

func textureChannels() []string {
	return []string{"map", "normalMap", "roughnessMap", "aoMap", "metalnessMap", "emissiveMap", "alphaMap"}
}

func countMaterialTextures(raw json.RawMessage) int {
	if len(raw) == 0 {
		return 0
	}
	var params map[string]any
	if err := json.Unmarshal(raw, &params); err != nil {
		return 0
	}
	seen := map[string]bool{}
	for _, channel := range textureChannels() {
		if value, ok := params[channel].(string); ok && value != "" {
			seen[value] = true
		}
	}
	return len(seen)
}

func estimateTriangles(geometry *Geometry) int {
	if geometry.Kind == "primitive" {
		return estimatePrimitiveTriangles(geometry)
	}
	return estimateProceduralTriangles(geometry)
}

func estimatePrimitiveTriangles(geometry *Geometry) int {
	p := geometry.Params
	count := func(key string) int { return maxInt(1, int(math.Floor(p[key]))) }
	openings := len(geometry.Openings)
	if openings > wallOpeningMax {
		openings = wallOpeningMax
	}
	switch geometry.Shape {
	case "box":
		return 12
	case "wedge":
		if openings == 0 {
			return 8
		}
		arches := minInt(openings*2, archOpeningWeight(geometry.Openings))
		return 8 + 20*openings + 4*16*arches
	case "sphere":
		return count("widthSegments") * (count("heightSegments") - 1) * 2
	case "cylinder":
		segments := count("radialSegments")
		caps := 0
		side := 0
		if p["radiusTop"] > 0 {
			caps += segments
			side++
		}
		if p["radiusBottom"] > 0 {
			caps += segments
			side++
		}
		return segments*side + caps
	case "cone":
		segments := count("radialSegments")
		arc := math.Min(360, math.Max(15, p["arcAngle"]))
		if arc < 360 {
			return segments*2 + 2
		}
		return segments * 2
	case "torus":
		return count("radialSegments") * count("tubularSegments") * 2
	case "plane":
		return 2
	case "capsule":
		return count("radialSegments") * (4*count("capSegments") + 2)
	case "roundedBox":
		segments := count("segments")
		return 12 * (2*segments + 1) * (2*segments + 1)
	case "trapezoidWall":
		if openings == 0 {
			return 12
		}
		arches := minInt(openings*2, archOpeningWeight(geometry.Openings))
		return 12 + 20*openings + 4*16*arches
	case "cylinderWall":
		slices := cylinderWallSegments(p["arcAngle"])
		if openings == 0 {
			return 16*slices - 4
		}
		arches := minInt(openings*2, archOpeningWeight(geometry.Openings))
		segments := minInt(64, maxInt(4, int(math.Floor(p["archSegments"]))))
		return (12 + 20*openings + 4*segments*arches) * slices
	case "dome":
		points := 2*domeProfileSegments + 3
		segments := count("radialSegments")
		arc := math.Min(360, math.Max(15, p["arcAngle"]))
		surface := segments * (points - 1) * 2
		caps := 0
		if arc < 360 {
			caps = 2 * (points - 3)
		}
		return surface + caps
	}
	return 100000
}

const domeProfileSegments = 16

// cylinderWallSegments 与 shared 的切片规则一致：每 5° 一段，夹在 8–72。
func cylinderWallSegments(arcAngle float64) int {
	angle := math.Min(360, math.Max(15, arcAngle))
	return minInt(72, maxInt(8, int(math.Ceil(angle/5))))
}

func estimateProceduralTriangles(geometry *Geometry) int {
	p := geometry.Params
	openings := len(geometry.Openings)
	if openings > wallOpeningMax {
		openings = wallOpeningMax
	}
	arches := minInt(openings*2, archOpeningWeight(geometry.Openings))
	count := func(key string) int { return maxInt(1, int(math.Floor(p[key]))) }
	switch geometry.Shape {
	case "hyperbolicParaboloid":
		return count("uSegments") * count("vSegments") * 2
	case "hyperboloidOneSheet", "helicoid", "surfaceOfRevolution":
		return count("radialSegments") * count("heightSegments") * 2
	case "hyperboloidTwoSheet":
		return count("radialSegments") * count("heightSegments") * 2 * 2
	case "threadedFastener":
		return fastenerPlanFromGeometry(geometry).triangles
	case "involuteGear":
		return planInvoluteGear(p).triangles
	case "rack":
		return planRack(p).triangles
	case "sprocket":
		return planSprocket(p).triangles
	case "shaft":
		return planShaft(p).triangles
	case "extrusionProfile":
		return planExtrusion(p, geometry.Series).triangles
	case "bearing":
		return planBearing(p).triangles
	case "wall":
		segments := minInt(64, maxInt(4, int(math.Floor(p["archSegments"]))))
		return 12 + 20*openings + 4*segments*arches
	}
	return 100000
}

func archOpeningWeight(openings []map[string]any) int {
	total := 0
	for _, opening := range openings {
		switch opening["shape"] {
		case "arch":
			total++
		case "circle":
			total += 2
		}
	}
	return total
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func worldMatrices(nodes []*Node) map[string]affine {
	locals := make(map[string]affine, len(nodes))
	parents := make(map[string]*string, len(nodes))
	for _, node := range nodes {
		locals[node.ID] = localMatrix(node)
		parents[node.ID] = node.ParentID
	}
	world := make(map[string]affine, len(nodes))
	var resolve func(id string, visited map[string]bool) affine
	resolve = func(id string, visited map[string]bool) affine {
		if cached, ok := world[id]; ok {
			return cached
		}
		if visited[id] {
			if local, ok := locals[id]; ok {
				return local
			}
			return identityAffine
		}
		visited[id] = true
		local, ok := locals[id]
		if !ok {
			local = identityAffine
		}
		parentID := parents[id]
		result := local
		if parentID != nil && *parentID != "" {
			result = multiplyAffine(resolve(*parentID, visited), local)
		}
		world[id] = result
		return result
	}
	for _, node := range nodes {
		resolve(node.ID, map[string]bool{})
	}
	return world
}

func canonicalMaterialKeyFromRaw(raw json.RawMessage) string {
	if len(raw) == 0 {
		return ""
	}
	var params map[string]any
	decoder := json.NewDecoder(strings.NewReader(string(raw)))
	decoder.UseNumber()
	if err := decoder.Decode(&params); err != nil {
		return ""
	}
	delete(params, "name")
	return canonicalMaterialKey(params)
}

// computeAssetMeta 计算 bbox/anchors/metrics，口径与 shared 的 computeAssetMetrics 对齐。
func computeAssetMeta(geometry *Geometry, material json.RawMessage) (json.RawMessage, json.RawMessage, json.RawMessage) {
	var bbox bboxView
	var anchors map[string]Vec3
	var metrics metricsView

	if geometry.Kind == "primitive" || geometry.Kind == "procedural" {
		box := expandByGeometry(nil, geometry, identityAffine)
		bbox = toBBox(box)
		anchors = anchorsFor(bbox)
		if geometry.Kind == "procedural" && geometry.Shape == "threadedFastener" {
			plan := fastenerPlanFromGeometry(geometry)
			headed := (geometry.PartType == "bolt" || geometry.PartType == "screw" || geometry.PartType == "") && geometry.HeadType != "set" && geometry.HeadType != ""
			headY := bbox.Max[1]
			if headed {
				headY = bbox.Max[1] - plan.dimensions.headHeight/2
			}
			anchors["head"] = roundVec(Vec3{bbox.Center[0], headY, bbox.Center[2]})
			anchors["tip"] = roundVec(Vec3{bbox.Center[0], bbox.Min[1], bbox.Center[2]})
			anchors["axis"] = Vec3{0, 1, 0}
		}
		textures := 0
		if len(material) > 0 {
			textures = countMaterialTextures(material)
		}
		materials := 0
		if len(material) > 0 {
			materials = 1
		}
		metrics = metricsView{
			Nodes: 1, Groups: 0, Meshes: 1,
			Triangles: estimateTriangles(geometry),
			Materials: materials, Textures: textures,
		}
	} else {
		world := worldMatrices(geometry.Nodes)
		var box *bboxAccumulator
		groups, meshes, triangles, pendingModels := 0, 0, 0, 0
		materialSnapshots := map[string]map[string]any{}
		fallbackUsed := false
		for _, node := range geometry.Nodes {
			if node.Type == "group" {
				groups++
				continue
			}
			meshes++
			if node.Geometry == nil {
				continue
			}
			if node.Geometry.Kind == "model" {
				pendingModels++
				continue
			}
			triangles += estimateTriangles(node.Geometry)
			box = expandByGeometry(box, node.Geometry, world[node.ID])
			if len(node.Material) > 0 {
				if snapshot := decodeMaterialSnapshot(node.Material); snapshot != nil {
					materialSnapshots[canonicalMaterialKey(snapshot)] = snapshot
				}
			} else if len(material) > 0 {
				fallbackUsed = true
			}
		}
		bbox = toBBox(box)
		anchors = anchorsFor(bbox)
		if fallbackUsed {
			if snapshot := decodeMaterialSnapshot(material); snapshot != nil {
				materialSnapshots[canonicalMaterialKey(snapshot)] = snapshot
			}
		}
		textureSet := map[string]bool{}
		for _, snapshot := range materialSnapshots {
			for _, channel := range textureChannels() {
				if value, ok := snapshot[channel].(string); ok && value != "" {
					textureSet[value] = true
				}
			}
		}
		metrics = metricsView{
			Nodes: len(geometry.Nodes), Groups: groups, Meshes: meshes,
			Triangles: triangles, Materials: len(materialSnapshots), Textures: len(textureSet),
		}
		if pendingModels > 0 {
			value := pendingModels
			metrics.PendingModels = &value
		}
	}

	bboxJSON, _ := json.Marshal(bbox)
	anchorsJSON, _ := json.Marshal(anchors)
	metricsJSON, _ := json.Marshal(metrics)
	return bboxJSON, anchorsJSON, metricsJSON
}

// ComputeGeometryMetrics 供项目版本与用户素材共用 P4 的几何统计口径。
func ComputeGeometryMetrics(raw json.RawMessage) (nodes, triangles int) {
	geometry, err := ParseGeometry(decodeRawValue(raw))
	if err != nil || geometry == nil {
		return 0, 0
	}
	_, _, encoded := computeAssetMeta(geometry, nil)
	var metrics metricsView
	if json.Unmarshal(encoded, &metrics) == nil {
		return metrics.Nodes, metrics.Triangles
	}
	return 0, 0
}

func decodeMaterialSnapshot(raw json.RawMessage) map[string]any {
	if len(raw) == 0 {
		return nil
	}
	var params map[string]any
	decoder := json.NewDecoder(strings.NewReader(string(raw)))
	decoder.UseNumber()
	if err := decoder.Decode(&params); err != nil {
		return nil
	}
	delete(params, "name")
	return params
}

func canonicalMaterialKey(params map[string]any) string {
	keys := make([]string, 0, len(params))
	for key := range params {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	var builder strings.Builder
	for _, key := range keys {
		builder.WriteString(key)
		builder.WriteString("=")
		encoded, _ := json.Marshal(params[key])
		builder.Write(encoded)
		builder.WriteString(";")
	}
	return builder.String()
}
