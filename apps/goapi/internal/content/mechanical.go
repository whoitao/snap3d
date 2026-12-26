package content

import "math"

const (
	gearTipSamples          = 3
	gearRootSamples         = 3
	gearHoleSegments        = 48
	sprocketSamplesPerTooth = 8
	sprocketHoleSegments    = 48
	bearingRingSegments     = 48
	bearingBallWidthSegs    = 12
	bearingBallHeightSegs   = 8
)

func positiveOr(value, fallback float64) float64 {
	if !math.IsNaN(value) && !math.IsInf(value, 0) && value > 0 {
		return value
	}
	return fallback
}

func clampInt(value float64, min, max int) int {
	rounded := math.Round(value)
	if math.IsNaN(value) || math.IsInf(value, 0) {
		rounded = float64(min)
	}
	if rounded < float64(min) {
		return min
	}
	if rounded > float64(max) {
		return max
	}
	return int(rounded)
}

func paramOr(params map[string]float64, key string, fallback float64) float64 {
	if value, ok := params[key]; ok && !math.IsNaN(value) && !math.IsInf(value, 0) {
		return value
	}
	return fallback
}

type involuteGearPlan struct {
	module    float64
	tipRadius float64
	faceWidth float64
	triangles int
}

func planInvoluteGear(params map[string]float64) involuteGearPlan {
	faceWidthHint := positiveOr(paramOr(params, "faceWidth", 0), 0)
	module := positiveOr(paramOr(params, "module", 0), fallbackModule(faceWidthHint))
	teeth := clampInt(paramOr(params, "teeth", 20), 8, 80)
	pressureAngle := math.Min(25, math.Max(10, paramOr(params, "pressureAngle", 0)))
	if pressureAngle == 0 {
		pressureAngle = 20
	}
	faceWidth := positiveOr(paramOr(params, "faceWidth", 0), module*5)
	helixAngle := math.Max(-45, math.Min(45, paramOr(params, "helixAngle", 0)))
	samplesPerFlank := clampInt(paramOr(params, "samplesPerFlank", 8), 8, 32)
	pitchRadius := (module * float64(teeth)) / 2
	rootRadius := math.Max(0.0001, pitchRadius-1.25*module)
	bore := paramOr(params, "bore", 0)
	if bore <= 0 || bore >= rootRadius*1.6 {
		bore = 0
	}
	keywayWidth := 0.0
	if bore > 0 {
		keywayWidth = math.Max(0, paramOr(params, "keywayWidth", 0))
	}
	profilePointCount := teeth * (samplesPerFlank*2 + gearTipSamples + gearRootSamples)
	holePointCount := 0
	if bore > 0 {
		holePointCount = gearHoleSegments
		if keywayWidth > 0 {
			holePointCount += 8
		}
	}
	heightSegments := 1
	if helixAngle != 0 {
		heightSegments = 4
	}
	ringPoints := profilePointCount + holePointCount
	return involuteGearPlan{
		module:    module,
		tipRadius: pitchRadius + module,
		faceWidth: faceWidth,
		triangles: ringPoints * (heightSegments*2 + 2),
	}
}

func fallbackModule(faceWidthHint float64) float64 {
	if faceWidthHint > 0 {
		return faceWidthHint / 5
	}
	return 0.002
}

type rackPlan struct {
	length    float64
	height    float64
	faceWidth float64
	triangles int
}

func planRack(params map[string]float64) rackPlan {
	faceWidthHint := positiveOr(paramOr(params, "faceWidth", 0), 0)
	module := positiveOr(paramOr(params, "module", 0), fallbackModule(faceWidthHint))
	teeth := clampInt(paramOr(params, "teeth", 20), 4, 80)
	faceWidth := positiveOr(paramOr(params, "faceWidth", 0), module*5)
	pitch := math.Pi * module
	length := pitch * float64(teeth)
	height := math.Max(module*2.25, positiveOr(paramOr(params, "height", 0), module*5))
	profilePointCount := teeth*4 + 4
	return rackPlan{length: length, height: height, faceWidth: faceWidth, triangles: profilePointCount * 4}
}

type sprocketPlan struct {
	tipRadius float64
	thickness float64
	triangles int
}

func planSprocket(params map[string]float64) sprocketPlan {
	thicknessHint := positiveOr(paramOr(params, "thickness", 0), 0)
	pitch := positiveOr(paramOr(params, "pitch", 0), fallbackSprocketPitch(thicknessHint))
	teeth := clampInt(paramOr(params, "teeth", 18), 9, 80)
	rollerDiameter := positiveOr(paramOr(params, "rollerDiameter", 0), pitch*0.6)
	thickness := positiveOr(paramOr(params, "thickness", 0), pitch/2)
	pitchRadius := pitch / (2 * math.Sin(math.Pi/float64(teeth)))
	rootRadius := math.Max(0.0001, pitchRadius-rollerDiameter*0.6)
	bore := paramOr(params, "bore", 0)
	if bore <= 0 || bore >= rootRadius*1.6 {
		bore = 0
	}
	profilePointCount := teeth * sprocketSamplesPerTooth
	holePointCount := 0
	if bore > 0 {
		holePointCount = sprocketHoleSegments
	}
	return sprocketPlan{
		tipRadius: pitchRadius + rollerDiameter*0.4,
		thickness: thickness,
		triangles: (profilePointCount + holePointCount) * 4,
	}
}

func fallbackSprocketPitch(thicknessHint float64) float64 {
	if thicknessHint > 0 {
		return thicknessHint * 2
	}
	return 0.0127
}

type shaftPlan struct {
	diameter  float64
	length    float64
	triangles int
}

func planShaft(params map[string]float64) shaftPlan {
	lengthHint := positiveOr(paramOr(params, "length", 0), 0)
	diameter := positiveOr(paramOr(params, "diameter", 0), fallbackShaftDiameter(lengthHint))
	length := positiveOr(paramOr(params, "length", 0), diameter*5)
	radialSegments := clampInt(paramOr(params, "radialSegments", 32), 8, 64)
	return shaftPlan{diameter: diameter, length: length, triangles: radialSegments * 8}
}

func fallbackShaftDiameter(lengthHint float64) float64 {
	if lengthHint > 0 {
		return lengthHint / 5
	}
	return 0.02
}

type extrusionSpec struct {
	size         float64
	slot         float64
	slotHead     float64
	slotDepth    float64
	bore         float64
	cornerRadius float64
}

var extrusionSpecs = map[string]extrusionSpec{
	"2020": {size: 20, slot: 6, slotHead: 10, slotDepth: 6, bore: 2.3, cornerRadius: 1.5},
	"3030": {size: 30, slot: 8, slotHead: 13, slotDepth: 8, bore: 3.3, cornerRadius: 2},
	"4040": {size: 40, slot: 8, slotHead: 13, slotDepth: 9, bore: 4.2, cornerRadius: 2.5},
}

type extrusionPlan struct {
	spec      extrusionSpec
	length    float64
	triangles int
}

func planExtrusion(params map[string]float64, series string) extrusionPlan {
	spec, ok := extrusionSpecs[series]
	if !ok {
		spec = extrusionSpecs["2020"]
	}
	size := paramOr(params, "size", 0)
	if size <= 0 {
		size = spec.size * 0.001
	}
	factor := size / spec.size
	if factor != 1 {
		spec = extrusionSpec{
			size: size, slot: spec.slot * factor, slotHead: spec.slotHead * factor,
			slotDepth: spec.slotDepth * factor, bore: spec.bore * factor, cornerRadius: spec.cornerRadius * factor,
		}
	}
	length := positiveOr(paramOr(params, "length", 0), size*25)
	capStart := paramOr(params, "capStart", 1) != 0
	capEnd := paramOr(params, "capEnd", 1) != 0
	caps := 0
	if capStart {
		caps++
	}
	if capEnd {
		caps++
	}
	profilePointCount := 10 * 4
	holePointCount := 48
	return extrusionPlan{spec: spec, length: length, triangles: (profilePointCount + holePointCount) * (2 + caps)}
}

type bearingPlan struct {
	outerRadius float64
	width       float64
	triangles   int
}

func planBearing(params map[string]float64) bearingPlan {
	outerHint := positiveOr(paramOr(params, "outerDiameter", 0), 0)
	bore := positiveOr(paramOr(params, "bore", 0), fallbackBearingBore(outerHint))
	outerDiameter := math.Max(bore*1.2, positiveOr(paramOr(params, "outerDiameter", 0), bore*2.75))
	width := positiveOr(paramOr(params, "width", 0), bore*0.875)
	ballCount := clampInt(paramOr(params, "ballCount", 8), 6, 30)
	ringPointCount := bearingRingSegments * 2
	ringTriangles := (ringPointCount*2 + ringPointCount*2) * 2
	ballTriangles := ballCount * bearingBallWidthSegs * bearingBallHeightSegs * 2
	return bearingPlan{
		outerRadius: outerDiameter / 2,
		width:       width,
		triangles:   ringTriangles + ballTriangles,
	}
}

func fallbackBearingBore(outerHint float64) float64 {
	if outerHint > 0 {
		return outerHint / 2.75
	}
	return 0.008
}
