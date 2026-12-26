package content

import "math"

type fastenerStandardRow struct {
	diameter        float64
	acrossFlats     float64
	headHeight      float64
	nutHeight       float64
	washerOuter     float64
	washerInner     float64
	washerThickness float64
}

var fastenerStandards = []fastenerStandardRow{
	{diameter: 3, acrossFlats: 5.5, headHeight: 2, nutHeight: 2.4, washerOuter: 7, washerInner: 3.2, washerThickness: 0.5},
	{diameter: 4, acrossFlats: 7, headHeight: 2.8, nutHeight: 3.2, washerOuter: 9, washerInner: 4.3, washerThickness: 0.8},
	{diameter: 5, acrossFlats: 8, headHeight: 3.5, nutHeight: 4.7, washerOuter: 10, washerInner: 5.3, washerThickness: 1},
	{diameter: 6, acrossFlats: 10, headHeight: 4, nutHeight: 5.2, washerOuter: 12, washerInner: 6.4, washerThickness: 1.6},
	{diameter: 8, acrossFlats: 13, headHeight: 5.3, nutHeight: 6.8, washerOuter: 16, washerInner: 8.4, washerThickness: 1.6},
	{diameter: 10, acrossFlats: 16, headHeight: 6.4, nutHeight: 8.4, washerOuter: 20, washerInner: 10.5, washerThickness: 2},
	{diameter: 12, acrossFlats: 18, headHeight: 7.5, nutHeight: 10.8, washerOuter: 24, washerInner: 13, washerThickness: 2.5},
}

type fastenerPlanParams struct {
	diameter        float64
	pitch           float64
	length          float64
	threadLength    float64
	radialSegments  int
	segmentsPerTurn int
	acrossFlats     *float64
	nutHeight       *float64
	washerInner     *float64
	washerOuter     *float64
	washerThickness *float64
	lengthProvided  bool
}

type fastenerDimensions struct {
	radius              float64
	pitch               float64
	length              float64
	acrossFlats         float64
	headHeight          float64
	nutHeight           float64
	washerOuter         float64
	washerInner         float64
	washerThickness     float64
	socketHeadDiameter  float64
	socketHeadHeight    float64
	panHeadDiameter     float64
	panHeadHeight       float64
	countersunkDiameter float64
	countersunkHeight   float64
	totalHeight         float64
	maxRadius           float64
}

type fastenerPiece struct {
	kind              string
	segments          int
	height            float64
	levelCount        int
	hole              bool
	capHole           bool
	capTop            bool
	capBottom         bool
	tubularSegments   int
	radialSegments    int
	capWidthSegments  int
	capHeightSegments int
}

func (p fastenerPiece) triangles() int {
	switch p.kind {
	case "ring":
		wallCount := p.levelCount - 1
		outer := p.segments * wallCount * 2
		inner := 0
		if p.hole {
			inner = p.segments * wallCount * 2
		}
		bottom := 0
		if p.capBottom {
			if p.hole {
				bottom = p.segments * 2
			} else {
				bottom = p.segments
			}
		}
		top := 0
		if p.capTop {
			if p.hole || p.capHole {
				top = p.segments * 2
			} else {
				top = p.segments
			}
		}
		return outer + inner + bottom + top
	case "well":
		return p.segments*2 + p.segments
	default:
		if p.height <= 0 {
			return 0
		}
		tube := p.tubularSegments * p.radialSegments * 2
		caps := p.capWidthSegments * maxInt(0, p.capHeightSegments-1) * 4
		return tube + caps
	}
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func fastenerUnitScaleToMm(diameter float64) float64 {
	if diameter >= 2.5 && diameter <= 14 {
		return 1
	}
	if diameter >= 0.25 && diameter <= 1.4 {
		return 10
	}
	return 1000
}

func inferFastenerUnit(diameter float64) string {
	switch fastenerUnitScaleToMm(diameter) {
	case 1:
		return "mm"
	case 10:
		return "cm"
	default:
		return "m"
	}
}

func standardForDiameter(diameterMm float64) *fastenerStandardRow {
	var nearest *fastenerStandardRow
	best := math.Inf(1)
	for index := range fastenerStandards {
		row := &fastenerStandards[index]
		distance := math.Abs(row.diameter - diameterMm)
		if distance < best {
			best = distance
			nearest = row
		}
	}
	if nearest != nil && best <= 0.51 {
		return nearest
	}
	return nil
}

func resolveFastenerDimensions(fields fastenerFields, params fastenerPlanParams) fastenerDimensions {
	unitScale := fastenerUnitScaleToMm(params.diameter)
	diameterMm := params.diameter * unitScale
	standard := standardForDiameter(diameterMm)
	toUnits := func(mm float64) float64 { return mm / unitScale }
	var legacyLength *float64
	if params.lengthProvided {
		value := params.length
		legacyLength = &value
	}

	acrossFlats := params.diameter * 1.625
	if standard != nil {
		acrossFlats = toUnits(standard.acrossFlats)
	}
	if params.acrossFlats != nil {
		acrossFlats = *params.acrossFlats
	}
	headHeight := params.diameter * 0.7
	if standard != nil {
		headHeight = toUnits(standard.headHeight)
	}
	nutHeight := params.diameter * 0.8
	if standard != nil {
		nutHeight = toUnits(standard.nutHeight)
	}
	if legacyLength != nil {
		nutHeight = *legacyLength
	}
	if params.nutHeight != nil {
		nutHeight = *params.nutHeight
	}
	washerOuter := params.diameter * 2
	if standard != nil {
		washerOuter = toUnits(standard.washerOuter)
	}
	if params.washerOuter != nil {
		washerOuter = *params.washerOuter
	}
	washerInner := params.diameter * 1.05
	if standard != nil {
		washerInner = toUnits(standard.washerInner)
	}
	if params.washerInner != nil {
		washerInner = *params.washerInner
	}
	washerThickness := params.diameter * 0.2
	if standard != nil {
		washerThickness = toUnits(standard.washerThickness)
	}
	if legacyLength != nil {
		washerThickness = *legacyLength
	}
	if params.washerThickness != nil {
		washerThickness = *params.washerThickness
	}

	socketHeadDiameter := params.diameter * 1.6
	socketHeadHeight := params.diameter
	panHeadDiameter := params.diameter * 1.8
	panHeadHeight := params.diameter * 0.56
	countersunkDiameter := params.diameter * 2.16
	countersunkHeight := params.diameter * 0.55

	hasHead := (fields.partType == "bolt" || fields.partType == "screw") && fields.headType != "set"

	totalHeight := params.length
	switch fields.partType {
	case "bolt", "screw":
		totalHeight = params.length
		if hasHead {
			totalHeight += headHeight
		}
	case "nut":
		totalHeight = nutHeight
	case "washer":
		totalHeight = washerThickness
	}

	headRadius := params.diameter / 2
	switch fields.headType {
	case "hex":
		headRadius = acrossFlats / 2 / math.Cos(math.Pi/6)
	case "socket":
		headRadius = socketHeadDiameter / 2
	case "pan":
		headRadius = panHeadDiameter / 2
	case "countersunk":
		headRadius = countersunkDiameter / 2
	}

	maxRadius := math.Max(params.diameter/2, 0)
	if fields.partType == "nut" {
		maxRadius = math.Max(maxRadius, acrossFlats/2/math.Cos(math.Pi/6))
	}
	if fields.partType == "washer" {
		maxRadius = math.Max(maxRadius, washerOuter/2)
	}
	if hasHead {
		maxRadius = math.Max(maxRadius, headRadius)
	}

	return fastenerDimensions{
		radius: params.diameter / 2, pitch: params.pitch, length: params.length,
		acrossFlats: acrossFlats, headHeight: headHeight, nutHeight: nutHeight,
		washerOuter: washerOuter, washerInner: washerInner, washerThickness: washerThickness,
		socketHeadDiameter: socketHeadDiameter, socketHeadHeight: socketHeadHeight,
		panHeadDiameter: panHeadDiameter, panHeadHeight: panHeadHeight,
		countersunkDiameter: countersunkDiameter, countersunkHeight: countersunkHeight,
		totalHeight: totalHeight, maxRadius: maxRadius,
	}
}

type fastenerFields struct {
	partType    string
	headType    string
	threadGrade string
}

type fastenerPlan struct {
	dimensions fastenerDimensions
	triangles  int
}

func readFastenerParams(params map[string]float64) fastenerPlanParams {
	read := func(key string, fallback float64) float64 {
		if value, ok := params[key]; ok && !math.IsNaN(value) && !math.IsInf(value, 0) {
			return value
		}
		return fallback
	}
	readOptional := func(key string) *float64 {
		if value, ok := params[key]; ok && !math.IsNaN(value) && !math.IsInf(value, 0) && value > 0 {
			return &value
		}
		return nil
	}
	rawLength, hasLength := params["length"]
	lengthProvided := hasLength && !math.IsNaN(rawLength) && !math.IsInf(rawLength, 0) && rawLength > 0
	return fastenerPlanParams{
		diameter:        read("diameter", 8),
		pitch:           math.Max(0.0001, read("pitch", 1.25)),
		length:          math.Max(0.0001, read("length", 30)),
		threadLength:    math.Max(0, read("threadLength", 22)),
		radialSegments:  clampInt(read("radialSegments", 24), 6, 64),
		segmentsPerTurn: clampInt(read("segmentsPerTurn", 8), 2, 24),
		acrossFlats:     readOptional("acrossFlats"),
		nutHeight:       readOptional("nutHeight"),
		washerInner:     readOptional("washerInner"),
		washerOuter:     readOptional("washerOuter"),
		washerThickness: readOptional("washerThickness"),
		lengthProvided:  lengthProvided,
	}
}

func ringPiece(yStart float64, segments int, height float64, levelCount int, hole, capTop, capBottom bool) fastenerPiece {
	return fastenerPiece{kind: "ring", segments: segments, height: height, levelCount: levelCount, hole: hole, capTop: capTop, capBottom: capBottom}
}

func threadPiece(specHeight float64, dims fastenerDimensions, params fastenerPlanParams, grade string) fastenerPiece {
	tubeRadius := math.Max(0.12*dims.radius*2, math.Min(0.45*dims.radius*2, 0.35*dims.pitch))
	usable := math.Max(0, specHeight-tubeRadius*2)
	turns := 0.0
	if dims.pitch > 0 {
		turns = usable / dims.pitch
	}
	tubularSegments := 0
	if dims.pitch > 0 && usable > 0 {
		tubularSegments = maxInt(8, int(math.Round(turns*float64(params.segmentsPerTurn))))
	}
	radialSegments := 4
	if grade == "L0" {
		radialSegments = 3
	}
	return fastenerPiece{
		kind: "thread", height: usable, tubularSegments: tubularSegments,
		radialSegments: radialSegments, capWidthSegments: 6, capHeightSegments: 3,
	}
}

func planThreadedFastener(fields fastenerFields, params fastenerPlanParams) fastenerPlan {
	dims := resolveFastenerDimensions(fields, params)
	pieces := make([]fastenerPiece, 0, 6)
	n := clampInt(float64(params.radialSegments), 6, 64)
	hexSegments := 6
	length := math.Max(0.0001, dims.length)
	hasHead := (fields.partType == "bolt" || fields.partType == "screw") && fields.headType != "set"
	diameter := dims.radius * 2

	switch fields.partType {
	case "nut":
		h := dims.nutHeight
		pieces = append(pieces, ringPiece(0, hexSegments, h, 4, true, true, true))
	case "washer":
		pieces = append(pieces, ringPiece(0, n, dims.washerThickness, 2, true, true, true))
	case "stud":
		h := length
		end := math.Min(diameter*2, h*0.35)
		if params.threadLength > 0 {
			end = math.Min(params.threadLength, h*0.5)
		}
		middle := math.Max(0.0001, h-end*2)
		pieces = append(pieces,
			ringPiece(0, n, end, 2, false, false, true),
			ringPiece(end, n, middle, 2, false, false, false),
			ringPiece(end+middle, n, end, 2, false, true, false),
			threadPiece(end, dims, params, fields.threadGrade),
			threadPiece(end, dims, params, fields.threadGrade),
		)
	default:
		fullThread := fields.partType == "setScrew" || fields.headType == "set"
		threadedHeight := length
		if !fullThread {
			requested := length
			if params.threadLength > 0 {
				requested = params.threadLength
			}
			threadedHeight = math.Min(requested, length)
		}
		unthreadedHeight := math.Max(0, length-threadedHeight)
		if unthreadedHeight > 0 {
			pieces = append(pieces, ringPiece(0, n, unthreadedHeight, 2, false, false, true))
		}
		if threadedHeight > 0 {
			pieces = append(pieces, fastenerPiece{
				kind: "ring", segments: n, height: threadedHeight, levelCount: 2,
				capBottom: unthreadedHeight == 0, capTop: fullThread, capHole: fullThread,
			})
			if fullThread {
				wellHeight := math.Min(diameter*0.5, length*0.3)
				pieces = append(pieces, fastenerPiece{kind: "well", segments: n, height: wellHeight})
			}
			pieces = append(pieces, threadPiece(threadedHeight, dims, params, fields.threadGrade))
		}
	}

	if hasHead {
		switch fields.headType {
		case "hex":
			pieces = append(pieces, ringPiece(0, hexSegments, dims.headHeight, 3, false, true, false))
		case "socket":
			socketApothem := 0.275 * diameter
			wellHeight := math.Min(dims.socketHeadHeight*0.55, diameter*0.5)
			pieces = append(pieces,
				fastenerPiece{kind: "ring", segments: n, height: dims.socketHeadHeight, levelCount: 3, capTop: true, capBottom: false, capHole: true},
				fastenerPiece{kind: "well", segments: n, height: wellHeight},
			)
			_ = socketApothem
		case "pan":
			pieces = append(pieces, fastenerPiece{kind: "ring", segments: n, height: dims.panHeadHeight, levelCount: 5, capTop: true, capBottom: false})
		case "countersunk":
			pieces = append(pieces, ringPiece(0, n, dims.countersunkHeight, 2, false, true, false))
		}
	}

	triangles := 0
	for _, piece := range pieces {
		triangles += piece.triangles()
	}
	return fastenerPlan{dimensions: dims, triangles: triangles}
}

func fastenerPlanFromGeometry(geometry *Geometry) fastenerPlan {
	fields := fastenerFields{
		partType:    geometry.PartType,
		headType:    geometry.HeadType,
		threadGrade: geometry.ThreadGrade,
	}
	if fields.partType == "" {
		fields.partType = "bolt"
	}
	if fields.headType == "" {
		fields.headType = "hex"
	}
	if fields.threadGrade == "" {
		fields.threadGrade = "L1"
	}
	return planThreadedFastener(fields, readFastenerParams(geometry.Params))
}

type fastenerValidationIssue struct {
	Field   string
	Message string
}

// validateFastenerGeometry 对齐 Node 的 B2 入库校验（API 层 422）。
func validateFastenerGeometry(geometry *Geometry, unit string) *fastenerValidationIssue {
	params := readFastenerParams(geometry.Params)
	partType := geometry.PartType
	if partType == "" {
		partType = "bolt"
	}
	headType := geometry.HeadType
	if headType == "" {
		headType = "hex"
	}
	toMm := 1000.0
	if unit == "mm" {
		toMm = 1
	} else if unit == "cm" {
		toMm = 10
	}
	diameterMm := params.diameter * toMm
	if diameterMm < 3-0.001 || diameterMm > 12+0.001 {
		return &fastenerValidationIssue{
			Field:   "diameter",
			Message: "直径必须为 M3–M12（当前 " + formatNumber(math.Round(diameterMm*1000)/1000) + " mm）",
		}
	}

	raw := geometry.Params
	positive := func(key string) bool {
		value, ok := raw[key]
		return ok && !math.IsNaN(value) && !math.IsInf(value, 0) && value > 0
	}
	if partType != "nut" && partType != "washer" && !positive("length") {
		return &fastenerValidationIssue{Field: "length", Message: "长度必须大于 0"}
	}
	if across, ok := raw["acrossFlats"]; ok && !math.IsNaN(across) && across > 0 && (partType == "nut" || (headType == "hex" && partType != "stud")) {
		if across <= params.diameter {
			return &fastenerValidationIssue{Field: "acrossFlats", Message: "对边必须大于公称直径"}
		}
		if across > params.diameter*4 {
			return &fastenerValidationIssue{Field: "acrossFlats", Message: "对边不能超过公称直径的 4 倍"}
		}
	}
	if partType == "nut" {
		if nutHeight, ok := raw["nutHeight"]; ok && !math.IsNaN(nutHeight) && nutHeight > 0 && nutHeight > params.diameter*3 {
			return &fastenerValidationIssue{Field: "nutHeight", Message: "螺母高度不能超过公称直径的 3 倍"}
		}
	}
	if partType == "washer" {
		standard := standardForDiameter(diameterMm)
		toUnits := func(mm float64) float64 { return mm / toMm }
		inner := params.diameter * 1.05
		outer := params.diameter * 2
		thickness := params.diameter * 0.2
		if standard != nil {
			inner = toUnits(standard.washerInner)
			outer = toUnits(standard.washerOuter)
			thickness = toUnits(standard.washerThickness)
		}
		if value, ok := raw["washerInner"]; ok {
			inner = value
		}
		if value, ok := raw["washerOuter"]; ok {
			outer = value
		}
		if value, ok := raw["washerThickness"]; ok {
			thickness = value
		} else if value, ok := raw["length"]; ok {
			thickness = value
		}
		if inner >= outer {
			return &fastenerValidationIssue{Field: "washerInner", Message: "垫圈内径必须小于外径"}
		}
		if inner < params.diameter*0.9 {
			return &fastenerValidationIssue{Field: "washerInner", Message: "垫圈内径不能小于公称直径的 0.9 倍"}
		}
		if outer > params.diameter*5 {
			return &fastenerValidationIssue{Field: "washerOuter", Message: "垫圈外径不能超过公称直径的 5 倍"}
		}
		if thickness > params.diameter*2 {
			return &fastenerValidationIssue{Field: "washerThickness", Message: "垫圈厚度不能超过公称直径的 2 倍"}
		}
	}
	if partType != "stud" && partType != "setScrew" && partType != "nut" && partType != "washer" && headType != "set" {
		if params.threadLength > params.length {
			return &fastenerValidationIssue{Field: "threadLength", Message: "螺纹长度不能大于杆长"}
		}
	}
	return nil
}
