// SPDX-License-Identifier: MIT
pragma solidity ^0.8.33;

contract CrowdFunding{
    mapping(address=>uint) public  contributions;
    uint public totalContributions;
    uint public startTime;
    string public name;
    uint public goal;
    uint public duration;
    uint public deadline;
    address payable public immutable owner;

    event Contributed(address indexed contributor, uint amount, uint totalContributions);
    event Withdrawn(address indexed owner, uint amount);
    constructor(
        string memory _name,uint _goal,uint _duration
    ){
        name=_name;
        goal=_goal;
        duration=_duration;
        startTime = block.timestamp;
        deadline=block.timestamp+duration;
        owner=payable (msg.sender);
    }
    function contribute()public payable{
        require(block.timestamp<deadline,"Time is over");
        contributions[msg.sender]+=msg.value;
        totalContributions+=msg.value;
        emit Contributed(msg.sender, msg.value, totalContributions);
    }
    function getContribute(address _address)public view returns(uint){
        return contributions[_address];
    }
    function gained()public view returns(uint){
        return totalContributions;
    }
    function goalReached()public view returns (bool){
        return totalContributions>=goal;
    }
    function ended() public view returns(bool){
         return block.timestamp > deadline;
    }
    function withdraw() public payable  {
        require(ended());
        require(msg.sender == owner, "Not owner");
        require(totalContributions >= goal, "Goal not reached");
        require(msg.value<=totalContributions);
        uint amount = address(this).balance;
        (bool success, ) = owner.call{value: amount}("");
        require(success, "Transfer failed");
        emit Withdrawn(owner, amount);
    }
}