// Controller that completes every level. Shown on the "Solutions and advice" page.
export const COMPLETE_SOLUTION_CODE = `using System;
using System.Collections.Generic;
using System.Linq;
using CSharpElevatorSaga.Contracts;

namespace MyElevatorSaga;

public sealed class MyController : ElevatorControllerBase
{
    private Dictionary<IElevator, HashSet<int>> _pressedFloors = new();
    private Dictionary<IElevator, int?> _destinationFloor = new();
    private Dictionary<IElevator, bool> _goingUp = new();
    private Dictionary<int, IFloor> _floorsDict = new();
    private List<IElevator> _elevators = new();

    public override void Init(IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
    {
        base.Init(elevators, floors);

        _elevators = elevators.ToList();
        _floorsDict = floors.ToDictionary(f => f.FloorNumber);

        foreach (var elevator in _elevators)
        {
            _pressedFloors[elevator] = new HashSet<int>();
            _destinationFloor[elevator] = null;
            _goingUp[elevator] = true;

            elevator.FloorButtonPressed += (e, floorNum) =>
            {
                _pressedFloors[e].Add(floorNum);
                UpdateDestinationFloor(e);
            };
        }
    }

    // Magic number: 0.6.
    // In the original solution this is the key to winning the hard levels.
    // When an elevator is more than 60% full we treat it as having no room left,
    // so other free elevators pick up passengers instead of everyone bunching up in one car.
    private bool HasRoom(IElevator elevator) => elevator.LoadFactor < 0.6;

    private bool ShouldStopAtFloor(IElevator elevator, int floorNum)
    {
        // 1. Someone inside pressed this button, so we must stop.
        if (_pressedFloors[elevator].Contains(floorNum)) return true;
        
        // 2. No room, do not stop.
        if (!HasRoom(elevator)) return false;

        var floor = _floorsDict[floorNum];
        bool wantsUp = floor.IsUpButtonPressed && _goingUp[elevator];
        bool wantsDown = floor.IsDownButtonPressed && !_goingUp[elevator];

        if (wantsUp || wantsDown)
        {
            // 3. Skip the floor if another elevator with room is already picking it up.
            foreach (var other in _elevators)
            {
                if (other == elevator) continue;
                
                if (_destinationFloor[other] == floorNum && 
                    _goingUp[other] == _goingUp[elevator] && 
                    HasRoom(other))
                {
                    return false; // Another elevator is already heading here.
                }
            }
            return true;
        }

        return false;
    }

    private bool IsGoodDestination(IElevator elevator, int floorNum)
    {
        if (_pressedFloors[elevator].Contains(floorNum)) return true;

        var floor = _floorsDict[floorNum];
        if (floor.IsUpButtonPressed || floor.IsDownButtonPressed)
        {
            int distance = Math.Abs(floorNum - elevator.CurrentFloor);

            // Skip it when a closer (or equally close) elevator with room already targets it.
            foreach (var other in _elevators)
            {
                if (other == elevator) continue;
                int otherDistance = Math.Abs(floorNum - other.CurrentFloor);

                if (otherDistance <= distance &&
                    _destinationFloor[other] == floorNum &&
                    _goingUp[other] == _goingUp[elevator] &&
                    HasRoom(other))
                {
                    return false; // A closer elevator is already handling this call.
                }
            }
            return true;
        }

        return false;
    }

    private int? GetTopFloorToVisit(IElevator elevator)
    {
        int maxFloor = _floorsDict.Keys.Max();
        for (int i = maxFloor; i >= 0; i--)
        {
            if (IsGoodDestination(elevator, i)) return i;
        }
        return null;
    }

    private int? GetBottomFloorToVisit(IElevator elevator)
    {
        int maxFloor = _floorsDict.Keys.Max();
        for (int i = 0; i <= maxFloor; i++)
        {
            if (IsGoodDestination(elevator, i)) return i;
        }
        return null;
    }

    private void SetDestinationFloor(IElevator elevator, int? floorNum)
    {
        if (_destinationFloor[elevator] == floorNum) return;

        _destinationFloor[elevator] = floorNum;
        
        // Rewrite the queue completely, as the original JS solution does.
        elevator.DestinationQueue.Clear();
        if (floorNum.HasValue)
        {
            elevator.DestinationQueue.Add(floorNum.Value);
            _goingUp[elevator] = floorNum.Value >= elevator.CurrentFloor;
        }
        
        // Keep the indicators in sync with the travel direction.
        elevator.GoingUpIndicator = _goingUp[elevator];
        elevator.GoingDownIndicator = !_goingUp[elevator];
        
        elevator.CheckDestinationQueue();
    }

    private void UpdateDestinationFloor(IElevator elevator)
    {
        int? floorToVisit = null;

        if (_goingUp[elevator])
        {
            floorToVisit = GetTopFloorToVisit(elevator);
            if (!floorToVisit.HasValue)
            {
                floorToVisit = GetBottomFloorToVisit(elevator);
                _goingUp[elevator] = false; // Turn around.
            }
        }
        else
        {
            floorToVisit = GetBottomFloorToVisit(elevator);
            if (!floorToVisit.HasValue)
            {
                floorToVisit = GetTopFloorToVisit(elevator);
                _goingUp[elevator] = true; // Turn around.
            }
        }

        // Nothing to do: park at floor 0.
        floorToVisit ??= 0;

        SetDestinationFloor(elevator, floorToVisit);
    }

    protected override void OnElevatorPassingFloor(IElevator elevator, int floorNumber, ElevatorDirection direction)
    {
        // Recompute the target before every floor in case new calls arrived.
        UpdateDestinationFloor(elevator);

        if (ShouldStopAtFloor(elevator, floorNumber))
        {
            // forceNow = true makes the elevator jump the queue and stop here.
            elevator.GoToFloor(floorNumber, true);
        }
    }

    protected override void OnElevatorStoppedAtFloor(IElevator elevator, int floorNumber)
    {
        var floor = _floorsDict[floorNumber];

        // We arrived at our target floor.
        if (_destinationFloor[elevator] == floorNumber)
        {
            _destinationFloor[elevator] = null;

            // Trick from the original: if we arrived going up but the only call here is down,
            // flip direction and indicators right away so we pick that passenger up next.
            if (_goingUp[elevator] && !floor.IsUpButtonPressed && floor.IsDownButtonPressed)
            {
                _goingUp[elevator] = false;
                elevator.GoingUpIndicator = false;
                elevator.GoingDownIndicator = true;
            }
            else if (!_goingUp[elevator] && floor.IsUpButtonPressed && !floor.IsDownButtonPressed)
            {
                _goingUp[elevator] = true;
                elevator.GoingUpIndicator = true;
                elevator.GoingDownIndicator = false;
            }
            else if (!floor.IsUpButtonPressed && !floor.IsDownButtonPressed)
            {
                UpdateDestinationFloor(elevator);
            }
        }

        // Clear the car button for this floor because we stopped here.
        _pressedFloors[elevator].Remove(floorNumber);
    }

    protected override void OnElevatorIdle(IElevator elevator)
    {
        // Enable both indicators so the idle car can pick up anyone on this floor.
        elevator.GoingUpIndicator = true;
        elevator.GoingDownIndicator = true;
        
        UpdateDestinationFloor(elevator);
    }

    protected override void OnFloorUpButtonPressed(IFloor floor)
    {
        WakeAnIdleElevator();
    }

    protected override void OnFloorDownButtonPressed(IFloor floor)
    {
        WakeAnIdleElevator();
    }

    // Immediately assign a newly arrived call to the first idle elevator.
    private void WakeAnIdleElevator()
    {
        foreach (var elevator in _elevators)
        {
            if (!_destinationFloor[elevator].HasValue)
            {
                UpdateDestinationFloor(elevator);
                break; // One is enough; the rest react to their own events.
            }
        }
    }
}
`
